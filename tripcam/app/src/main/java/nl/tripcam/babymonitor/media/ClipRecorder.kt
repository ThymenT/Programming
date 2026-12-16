package nl.tripcam.babymonitor.media

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Rect
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.view.Surface
import java.io.File
import java.nio.ByteBuffer
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Records what is on screen (bitmaps grabbed from the video view) plus the decoded camera
 * audio (PCM16 tapped from [AudioLevelProcessor]) into an H.264/AAC MP4.
 * All codec work happens on one private thread.
 */
class ClipRecorder(
    private val outFile: File,
    width: Int,
    height: Int,
    private val audioRate: Int,
    private val audioChannels: Int,
) {
    private val w = width and 1.inv()
    private val h = height and 1.inv()
    private val exec = Executors.newSingleThreadExecutor { Thread(it, "clip-recorder") }
    private lateinit var video: MediaCodec
    private var audio: MediaCodec? = null
    private lateinit var surface: Surface
    private lateinit var muxer: MediaMuxer
    private var videoTrack = -1
    private var audioTrack = -1
    private var muxing = false
    private val pending = ArrayList<Triple<Int, ByteBuffer, MediaCodec.BufferInfo>>()
    private var baseUs = -1L
    private var audioStartUs = -1L
    private var audioFrames = 0L
    @Volatile var running = false; private set
    private val info = MediaCodec.BufferInfo()

    fun start() {
        exec.submit {
            val vf = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, w, h).apply {
                setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
                setInteger(MediaFormat.KEY_BIT_RATE, (w * h * 4).coerceIn(800_000, 6_000_000))
                setInteger(MediaFormat.KEY_FRAME_RATE, 15)
                setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
            }
            video = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
            video.configure(vf, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            surface = video.createInputSurface()
            video.start()
            if (audioRate > 0 && audioChannels in 1..2) {
                val af = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, audioRate, audioChannels).apply {
                    setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
                    setInteger(MediaFormat.KEY_BIT_RATE, 64_000 * audioChannels)
                    setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384)
                }
                audio = runCatching {
                    MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC).apply {
                        configure(af, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE); start()
                    }
                }.getOrNull()
            }
            muxer = MediaMuxer(outFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            running = true
        }.get(5, TimeUnit.SECONDS)
    }

    /** Draws one frame. [bmp] is owned by the recorder afterwards (it will be recycled). */
    fun drawFrame(bmp: Bitmap) {
        if (!running) { bmp.recycle(); return }
        exec.execute {
            if (!running) { bmp.recycle(); return@execute }
            runCatching {
                val c = surface.lockHardwareCanvas()
                c.drawColor(Color.BLACK)
                val scale = minOf(w / bmp.width.toFloat(), h / bmp.height.toFloat())
                val dw = (bmp.width * scale).toInt(); val dh = (bmp.height * scale).toInt()
                val l = (w - dw) / 2; val t = (h - dh) / 2
                c.drawBitmap(bmp, null, Rect(l, t, l + dw, t + dh), null)
                surface.unlockCanvasAndPost(c)
            }
            bmp.recycle()
            drain(video, isVideo = true, eos = false)
        }
    }

    fun writePcm(data: ByteBuffer) {
        val enc = audio ?: return
        if (!running) return
        val copy = ByteBuffer.allocate(data.remaining()).put(data).also { it.flip() }
        exec.execute {
            if (!running) return@execute
            val nowUs = System.nanoTime() / 1000
            if (audioStartUs < 0) audioStartUs = nowUs
            while (copy.hasRemaining()) {
                val idx = enc.dequeueInputBuffer(10_000)
                if (idx < 0) break
                val ib = enc.getInputBuffer(idx)!!
                ib.clear()
                val frameBytes = 2 * audioChannels
                val n = minOf(ib.remaining(), copy.remaining()) / frameBytes * frameBytes
                if (n <= 0) { enc.queueInputBuffer(idx, 0, 0, 0, 0); break }
                val slice = copy.duplicate(); slice.limit(copy.position() + n)
                ib.put(slice)
                copy.position(copy.position() + n)
                val pts = audioStartUs + audioFrames * 1_000_000L / audioRate
                audioFrames += n / (2 * audioChannels)
                enc.queueInputBuffer(idx, 0, n, pts, 0)
            }
            drain(enc, isVideo = false, eos = false)
        }
    }

    /** Stops and finalizes the file. Returns false if nothing usable was written. */
    fun stop(): Boolean {
        if (!running) return false
        return exec.submit<Boolean> {
            running = false
            runCatching { video.signalEndOfInputStream() }
            drain(video, isVideo = true, eos = true)
            audio?.let { a ->
                runCatching {
                    val idx = a.dequeueInputBuffer(10_000)
                    if (idx >= 0) a.queueInputBuffer(idx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                }
                drain(a, isVideo = false, eos = true)
            }
            val ok = muxing
            runCatching { video.stop() }; runCatching { video.release() }
            audio?.let { runCatching { it.stop() }; runCatching { it.release() } }
            runCatching { surface.release() }
            runCatching { if (muxing) muxer.stop() }
            runCatching { muxer.release() }
            ok
        }.get(10, TimeUnit.SECONDS).also { exec.shutdown() }
    }

    private fun drain(codec: MediaCodec, isVideo: Boolean, eos: Boolean) {
        val deadline = System.currentTimeMillis() + if (eos) 2_000 else 0
        while (true) {
            val idx = codec.dequeueOutputBuffer(info, if (eos) 10_000 else 0)
            when {
                idx == MediaCodec.INFO_TRY_AGAIN_LATER -> {
                    if (!eos || System.currentTimeMillis() > deadline) return
                }
                idx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                    if (isVideo) videoTrack = muxer.addTrack(codec.outputFormat)
                    else audioTrack = muxer.addTrack(codec.outputFormat)
                    maybeStartMuxer()
                }
                idx >= 0 -> {
                    val buf = codec.getOutputBuffer(idx)!!
                    val isConfig = info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0
                    if (!isConfig && info.size > 0) {
                        val copy = ByteBuffer.allocate(info.size)
                        buf.position(info.offset); buf.limit(info.offset + info.size)
                        copy.put(buf); copy.flip()
                        val bi = MediaCodec.BufferInfo().apply {
                            set(0, info.size, info.presentationTimeUs, info.flags)
                        }
                        write(if (isVideo) TRACK_VIDEO else TRACK_AUDIO, copy, bi)
                    }
                    codec.releaseOutputBuffer(idx, false)
                    if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return
                }
                else -> return
            }
        }
    }

    private fun maybeStartMuxer() {
        if (muxing || videoTrack < 0) return
        if (audio != null && audioTrack < 0) return
        muxer.start()
        muxing = true
        pending.sortBy { it.third.presentationTimeUs }
        pending.forEach { (t, b, i) -> write(t, b, i) }
        pending.clear()
    }

    private fun write(kind: Int, buf: ByteBuffer, bi: MediaCodec.BufferInfo) {
        if (!muxing) {
            if (pending.size < 600) pending.add(Triple(kind, buf, bi))
            return
        }
        if (kind == TRACK_VIDEO && baseUs < 0) baseUs = bi.presentationTimeUs
        if (baseUs < 0) return // drop audio that arrives before the first frame
        val pts = bi.presentationTimeUs - baseUs
        if (pts < 0) return
        bi.presentationTimeUs = pts
        val track = if (kind == TRACK_VIDEO) videoTrack else audioTrack
        if (track >= 0) runCatching { muxer.writeSampleData(track, buf, bi) }
    }

    companion object {
        private const val TRACK_VIDEO = 0
        private const val TRACK_AUDIO = 1
    }
}
