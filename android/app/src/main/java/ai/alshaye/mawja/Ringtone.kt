package ai.alshaye.mawja

/** نغمات الرنين المتاحة، كما في الآيفون. الملفات في res/raw، وكلها أصلية مولّدة لموجة. */
enum class Ringtone(val key: String, val resource: Int) {
    MAWJA("mawja", R.raw.ring),
    NADA("nada", R.raw.ring_nada),
    CLASSIC("classic", R.raw.ring_classic),
    NABD("nabd", R.raw.ring_nabd),
    WATAR("watar", R.raw.ring_watar),
    MAWJ("mawj", R.raw.ring_mawj),
    IQAA("iqaa", R.raw.ring_iqaa);

    val title: String
        get() = when (this) {
            MAWJA -> tr("موجة", "Mawja")
            NADA -> tr("ندى", "Dew")
            CLASSIC -> tr("كلاسيك", "Classic")
            NABD -> tr("نبض", "Pulse")
            WATAR -> tr("وتر", "Strings")
            MAWJ -> tr("موج", "Tide")
            IQAA -> tr("إيقاع", "Rhythm")
        }

    val detail: String
        get() = when (this) {
            MAWJA -> tr("النغمة الأصلية", "The original tone")
            NADA -> tr("أجراس ناعمة هادئة", "Soft, calm bells")
            CLASSIC -> tr("رنين الهاتف القديم", "Old telephone ring")
            NABD -> tr("نبضات رقمية حديثة", "Modern digital pulses")
            WATAR -> tr("وتر منقور على مقام الحجاز", "Plucked string in Hijaz")
            MAWJ -> tr("نغمتان دافئتان كالموجة", "Two warm, swelling notes")
            IQAA -> tr("دُم وتَك مع جرس", "Drum beat with a bell")
        }

    companion object {
        const val STORAGE_KEY = "ringtone"
        fun from(key: String?): Ringtone = entries.firstOrNull { it.key == key } ?: MAWJA
    }
}
