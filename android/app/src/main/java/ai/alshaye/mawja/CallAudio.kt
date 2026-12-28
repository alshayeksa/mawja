package ai.alshaye.mawja

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator

/**
 * صوت المكالمة: وضع الاتصال (إلغاء الصدى من النظام، والصوت من سماعة الأذن)،
 * مكبّر الصوت، وإطفاء الشاشة عند الأذن.
 */
object CallAudio {
    private var audio: AudioManager? = null
    private var focus: AudioFocusRequest? = null
    private var proximity: PowerManager.WakeLock? = null
    private var active = false

    fun start(context: Context) {
        if (active) return
        active = true
        val manager = context.getSystemService(AudioManager::class.java)
        audio = manager
        manager.mode = AudioManager.MODE_IN_COMMUNICATION
        val attributes = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build()
        focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
            .setAudioAttributes(attributes)
            .build()
            .also { manager.requestAudioFocus(it) }

        val power = context.getSystemService(PowerManager::class.java)
        if (power.isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)) {
            proximity = power.newWakeLock(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK, "mawja:proximity")
        }
        setSpeaker(false)
    }

    /** هل يخرج الصوت الآن من سماعة الأذن (لا من سماعة رأس أو بلوتوث)؟ */
    fun onEarpiece(): Boolean {
        val manager = audio ?: return false
        if (Build.VERSION.SDK_INT >= 31) {
            val type = manager.communicationDevice?.type ?: return true
            return type == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
        }
        @Suppress("DEPRECATION")
        return !manager.isSpeakerphoneOn && !manager.isBluetoothScoOn && !manager.isWiredHeadsetOn
    }

    fun setSpeaker(on: Boolean) {
        val manager = audio ?: return
        if (Build.VERSION.SDK_INT >= 31) {
            val speaker = manager.availableCommunicationDevices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
            if (on && speaker != null) manager.setCommunicationDevice(speaker) else manager.clearCommunicationDevice()
        } else {
            @Suppress("DEPRECATION")
            manager.isSpeakerphoneOn = on
        }
        // الشاشة تنطفئ عند الأذن فقط إذا كان الصوت من سماعة الأذن
        proximity?.let { lock ->
            if (on && lock.isHeld) lock.release()
            if (!on && !lock.isHeld) lock.acquire(4 * 60 * 60 * 1000L)
        }
    }

    fun stop() {
        if (!active) return
        active = false
        proximity?.let { if (it.isHeld) it.release() }
        proximity = null
        audio?.let { manager ->
            if (Build.VERSION.SDK_INT >= 31) {
                manager.clearCommunicationDevice()
            } else {
                @Suppress("DEPRECATION")
                manager.isSpeakerphoneOn = false
            }
            manager.mode = AudioManager.MODE_NORMAL
            focus?.let { manager.abandonAudioFocusRequest(it) }
        }
        focus = null
        audio = null
    }
}

/** رنين المكالمة الواردة (النغمة المختارة مع اهتزاز)، ونغمة الانتظار عند المتصل (ringback.wav) إلى أن يرد الطرف الآخر. */
class Ringer(private val context: Context) {
    private var player: MediaPlayer? = null
    private var vibrator: Vibrator? = null

    /** تُسمع من سماعة الأذن مثل أي مكالمة */
    fun startRingback() {
        if (player != null) return
        play(R.raw.ringback, AudioAttributes.USAGE_VOICE_COMMUNICATION_SIGNALLING, volume = 0.5f)
    }

    /** يتبع وضع الجوال: صامت بلا صوت ولا اهتزاز، واهتزاز فقط في وضع الاهتزاز */
    fun startRing() {
        if (player != null) return
        play(AppModel.ringtone.resource, AudioAttributes.USAGE_NOTIFICATION_RINGTONE, volume = 1f)
        val mode = context.getSystemService(AudioManager::class.java).ringerMode
        if (mode != AudioManager.RINGER_MODE_SILENT) {
            @Suppress("DEPRECATION")
            vibrator = (context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator)?.also {
                val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build()
                it.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 700, 1300), 0), attributes)
            }
        }
    }

    fun stop() {
        player?.let {
            runCatching { it.stop() }
            it.release()
        }
        player = null
        vibrator?.cancel()
        vibrator = null
    }

    private fun play(resource: Int, usage: Int, volume: Float) {
        player = runCatching {
            MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes.Builder().setUsage(usage).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
                )
                context.resources.openRawResourceFd(resource).use { setDataSource(it.fileDescriptor, it.startOffset, it.length) }
                isLooping = true
                setVolume(volume, volume)
                prepare()
                start()
            }
        }.getOrNull()
    }
}
