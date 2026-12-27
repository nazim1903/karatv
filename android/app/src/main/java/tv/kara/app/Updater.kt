package tv.kara.app

import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicBoolean

/**
 * The Update button in Settings: downloads the newest KaraTV.apk from the GitHub releases page
 * and hands it to the system to install over this one (settings are kept). Android only accepts
 * it when it is signed with the same key. The address is fixed in the app, not given by the page.
 */
class Updater(private val activity: Activity, private val tell: (JSONObject) -> Unit) {
    private val busy = AtomicBoolean(false)
    private val action = "${activity.packageName}.UPDATE_STATUS"

    private val receiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
                // the system's own "Do you want to update this app?"
                PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                    @Suppress("DEPRECATION")
                    val ask = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                    try {
                        activity.startActivity(ask)
                    } catch (e: Exception) {
                        failed(e.message)
                    }
                }
                PackageInstaller.STATUS_SUCCESS -> busy.set(false)
                PackageInstaller.STATUS_FAILURE_ABORTED -> {
                    busy.set(false)
                    tell(JSONObject().put("state", "cancelled"))
                }
                else -> failed(intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "status $status")
            }
        }
    }

    init {
        ContextCompat.registerReceiver(activity, receiver, IntentFilter(action), ContextCompat.RECEIVER_NOT_EXPORTED)
    }

    fun close() = activity.unregisterReceiver(receiver)

    fun start() {
        if (!busy.compareAndSet(false, true)) return
        if (Build.VERSION.SDK_INT >= 26 && !activity.packageManager.canRequestPackageInstalls()) {
            // asked once: "Install unknown apps" for KaraTV
            busy.set(false)
            tell(JSONObject().put("state", "permission"))
            activity.runOnUiThread { openPermission() }
            return
        }
        Thread {
            try {
                install(download())
            } catch (e: Exception) {
                failed(e.message)
            }
        }.start()
    }

    private fun openPermission() {
        val own = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${activity.packageName}"))
        for (i in listOf(own, Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS), Intent(Settings.ACTION_SETTINGS))) {
            try {
                activity.startActivity(i)
                return
            } catch (e: Exception) {
                /* this device has no such screen: the next one */
            }
        }
    }

    private fun failed(message: String?) {
        busy.set(false)
        tell(JSONObject().put("state", "error").put("message", message ?: "update failed"))
    }

    private fun download(): File {
        val file = File(activity.cacheDir, "update.apk")
        val con = URL(activity.getString(R.string.update_url)).openConnection() as HttpURLConnection
        con.connectTimeout = 15_000
        con.readTimeout = 60_000
        try {
            if (con.responseCode != 200) throw IOException("status ${con.responseCode}")
            val total = con.contentLength.toLong()
            var done = 0L
            var shown = -1
            con.inputStream.use { input ->
                file.outputStream().use { out ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                        done += n
                        val pct = if (total > 0) (done * 100 / total).toInt() else 0
                        if (pct != shown) {
                            shown = pct
                            tell(JSONObject().put("state", "downloading").put("pct", pct))
                        }
                    }
                }
            }
            if (total > 0 && done != total) throw IOException("the download stopped early")
        } finally {
            con.disconnect()
        }
        return file
    }

    private fun install(apk: File) {
        tell(JSONObject().put("state", "installing"))
        val installer = activity.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        params.setAppPackageName(activity.packageName)
        // Android 12 and later may update an app that updates itself without asking
        if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        val id = installer.createSession(params)
        installer.openSession(id).use { session ->
            session.openWrite("KaraTV.apk", 0, apk.length()).use { out ->
                apk.inputStream().use { it.copyTo(out) }
                session.fsync(out)
            }
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
            val back = PendingIntent.getBroadcast(activity, id, Intent(action).setPackage(activity.packageName), flags)
            session.commit(back.intentSender)
        }
        apk.delete()
    }
}
