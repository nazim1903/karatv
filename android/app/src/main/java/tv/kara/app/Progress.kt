package tv.kara.app

import android.content.Context

/** Where the film was, kept while it plays (the app hands it to the watch history afterwards). */
object Progress {
    private const val FILE = "karatv-player"
    private const val KEY = "pending"

    fun save(c: Context, json: String) = c.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putString(KEY, json).apply()
    fun read(c: Context): String? = c.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString(KEY, null)
    fun clear(c: Context) = c.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().remove(KEY).apply()
}
