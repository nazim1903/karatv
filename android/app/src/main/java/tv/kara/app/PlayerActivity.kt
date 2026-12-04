package tv.kara.app

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.TextView
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.CaptionStyleCompat
import androidx.media3.ui.PlayerView
import androidx.media3.ui.SubtitleView
import org.json.JSONObject

/**
 * Films and episodes, played by the Fire Stick's own video player: it plays MKV / HEVC / 4K that
 * a web page can't, and shows the subtitles and audio languages inside the file as well as the
 * online subtitles. Keys: ◀ ▶ back 10 s / forward 30 s · OK pause/play · ▲ ▼ the control bar
 * (subtitles and audio are in it) · ⏪ ⏩ ⏯ on the remote · Back leaves the film.
 */
@OptIn(UnstableApi::class)
class PlayerActivity : Activity() {
    private lateinit var player: ExoPlayer
    private lateinit var view: PlayerView
    private lateinit var title: TextView
    private lateinit var note: TextView
    private lateinit var req: JSONObject
    private val handler = Handler(Looper.getMainLooper())
    private var finished = false

    private val saver = object : Runnable {
        override fun run() {
            saveProgress("progress")
            handler.postDelayed(this, 10_000)
        }
    }
    private val hideNote = Runnable { note.visibility = View.GONE }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        req = JSONObject(intent.getStringExtra(REQUEST) ?: "{}")

        // subtitles: the language chosen in Settings (inside the file or online), else off
        val prefLang = req.optString("lang").takeIf { it.isNotEmpty() && it != "null" }
        val selector = DefaultTrackSelector(this).apply {
            setParameters(
                buildUponParameters()
                    .setPreferredTextLanguage(prefLang)
                    .setSelectUndeterminedTextLanguage(false)
                    .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, prefLang == null),
            )
        }
        val http = DefaultHttpDataSource.Factory()
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(20_000)
            .setReadTimeoutMs(30_000)
            .setUserAgent("KaraTV/1.0 (Android) ExoPlayer")
        player = ExoPlayer.Builder(this)
            .setRenderersFactory(DefaultRenderersFactory(this).setEnableDecoderFallback(true).setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER))
            .setMediaSourceFactory(DefaultMediaSourceFactory(DefaultDataSource.Factory(this, http)))
            .setTrackSelector(selector)
            .setSeekBackIncrementMs(10_000)
            .setSeekForwardIncrementMs(30_000)
            .build()

        view = PlayerView(this).apply {
            player = this@PlayerActivity.player
            useController = true
            setShowSubtitleButton(true)
            setShowNextButton(false)
            setShowPreviousButton(false)
            setShowFastForwardButton(true)
            setShowRewindButton(true)
            controllerShowTimeoutMs = 5_000
            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
            setKeepContentOnPlayerReset(true)
            setShowBuffering(PlayerView.SHOW_BUFFERING_ALWAYS)
            subtitleView?.apply {
                setStyle(CaptionStyleCompat(Color.WHITE, 0x99000000.toInt(), Color.TRANSPARENT, CaptionStyleCompat.EDGE_TYPE_DROP_SHADOW, Color.BLACK, Typeface.DEFAULT_BOLD))
                setFractionalTextSize(SubtitleView.DEFAULT_TEXT_SIZE_FRACTION * when (req.optString("size")) { "s" -> 1.0f; "l" -> 1.6f; else -> 1.3f })
                setApplyEmbeddedStyles(false)
            }
        }
        title = TextView(this).apply {
            text = req.optString("title")
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 30f)
            typeface = Typeface.DEFAULT_BOLD
            setShadowLayer(6f, 0f, 2f, Color.BLACK)
            setPadding(64, 40, 64, 0)
        }
        note = TextView(this).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 24f)
            typeface = Typeface.DEFAULT_BOLD
            setBackgroundColor(0xCC0D1220.toInt())
            setPadding(40, 20, 40, 20)
            visibility = View.GONE
        }
        view.setControllerVisibilityListener(PlayerView.ControllerVisibilityListener { v -> title.visibility = v })
        setContentView(FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            addView(view, FrameLayout.LayoutParams(-1, -1))
            addView(title, FrameLayout.LayoutParams(-1, -2, Gravity.TOP))
            addView(note, FrameLayout.LayoutParams(-2, -2, Gravity.TOP or Gravity.END).apply { setMargins(0, 48, 64, 0) })
        })

        player.addListener(object : Player.Listener {
            override fun onTracksChanged(tracks: androidx.media3.common.Tracks) {
                val text = tracks.groups.filter { it.type == C.TRACK_TYPE_TEXT }
                    .joinToString { g -> (0 until g.length).joinToString { i -> "${g.getTrackFormat(i).language}${if (g.isTrackSelected(i)) "*" else ""}" } }
                val audio = tracks.groups.filter { it.type == C.TRACK_TYPE_AUDIO }
                    .joinToString { g -> (0 until g.length).joinToString { i -> "${g.getTrackFormat(i).language}/${g.getTrackFormat(i).sampleMimeType?.substringAfter('/')}${if (g.isTrackSelected(i)) "*" else ""}" } }
                val video = tracks.groups.firstOrNull { it.type == C.TRACK_TYPE_VIDEO }?.getTrackFormat(0)
                Log.i("KaraTV", "subtitle tracks: [$text] · audio: [$audio] · video: ${video?.sampleMimeType} ${video?.width}x${video?.height}")
            }

            override fun onPlaybackStateChanged(state: Int) {
                if (state == Player.STATE_ENDED) leave(if (req.optBoolean("next")) "next" else "ended")
            }

            override fun onPlayerError(error: PlaybackException) {
                val hint = if (error.errorCode == PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED || error.errorCode == PlaybackException.ERROR_CODE_DECODER_INIT_FAILED)
                    "This file's video or sound format isn't supported by this device." else "This film couldn't play (${error.errorCodeName}). Press Back."
                flash(hint, 0)
            }
        })

        player.setMediaItem(mediaItem())
        val start = (req.optDouble("start", 0.0) * 1000).toLong()
        if (start > 0) player.seekTo(start)
        player.playWhenReady = true
        player.prepare()
        handler.postDelayed(saver, 10_000)
    }

    private fun mediaItem(): MediaItem {
        val subs = req.optJSONArray("subs")
        val configs = (0 until (subs?.length() ?: 0)).mapNotNull { i ->
            val s = subs!!.optJSONObject(i) ?: return@mapNotNull null
            val url = s.optString("url").takeIf { it.isNotEmpty() } ?: return@mapNotNull null
            MediaItem.SubtitleConfiguration.Builder(Uri.parse(url))
                .setMimeType(if (url.contains(".vtt", true)) MimeTypes.TEXT_VTT else MimeTypes.APPLICATION_SUBRIP)
                .setLanguage(s.optString("lang"))
                .setLabel(s.optString("label") + " (online)")
                .build()
        }
        Log.i("KaraTV", "online subtitles given: ${configs.size} (${configs.joinToString { it.language ?: "?" }}), preferred: ${req.optString("lang")}")
        return MediaItem.Builder().setUri(req.optString("url")).setSubtitleConfigurations(configs).build()
    }

    /** Keys while the control bar is hidden: ◀ ▶ jump, OK pause; once it shows, the arrows move along it. */
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val down = event.action == KeyEvent.ACTION_DOWN
        when (event.keyCode) {
            KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_ESCAPE -> {
                if (down && event.repeatCount == 0) leave("back")
                return true
            }
            KeyEvent.KEYCODE_MEDIA_NEXT -> {
                if (down && req.optBoolean("next")) leave("next")
                return true
            }
        }
        if (!view.isControllerFullyVisible) {
            when (event.keyCode) {
                KeyEvent.KEYCODE_DPAD_LEFT -> { if (down) jump(-10) ; return true }
                KeyEvent.KEYCODE_DPAD_RIGHT -> { if (down) jump(30) ; return true }
                KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> {
                    if (down && event.repeatCount == 0) {
                        player.playWhenReady = !player.playWhenReady
                        view.showController()
                    }
                    return true
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun jump(secs: Int) {
        val dur = player.duration.takeIf { it > 0 } ?: Long.MAX_VALUE
        player.seekTo((player.currentPosition + secs * 1000L).coerceIn(0, dur))
        flash("${if (secs < 0) "−" else "+"}${kotlin.math.abs(secs)} s · ${fmt(player.currentPosition)}", 2500)
    }

    private fun flash(text: String, ms: Long) {
        note.text = text
        note.visibility = View.VISIBLE
        handler.removeCallbacks(hideNote)
        if (ms > 0) handler.postDelayed(hideNote, ms)
    }

    private fun fmt(ms: Long): String {
        val s = ms / 1000
        return if (s >= 3600) "%d:%02d:%02d".format(s / 3600, s / 60 % 60, s % 60) else "%d:%02d".format(s / 60, s % 60)
    }

    private fun result(action: String): String = JSONObject()
        .put("key", req.optString("key"))
        .put("pos", player.currentPosition / 1000.0)
        .put("dur", if (player.duration > 0) player.duration / 1000.0 else 0.0)
        .put("action", action)
        .put("meta", req.optJSONObject("meta"))
        .toString()

    private fun saveProgress(action: String) {
        if (player.duration > 0) Progress.save(this, result(action))
    }

    private fun leave(action: String) {
        if (finished) return
        finished = true
        val r = result(action)
        Progress.save(this, r)
        setResult(RESULT_OK, Intent().putExtra(RESULT, r))
        finish()
    }

    override fun onPause() {
        super.onPause()
        saveProgress("progress")
        player.pause()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        player.release()
        super.onDestroy()
    }

    companion object {
        const val REQUEST = "request"
        const val RESULT = "result"
    }
}
