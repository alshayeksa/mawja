# موجة | Mawja — رفع التحديث 1.3 إلى App Store

تحديث صغير للمكالمات. كل ما لم يُذكر هنا يبقى كما هو في الإصدار 1.2 (`update-1.2.md`): الوصف، والكلمات المفتاحية، والصور، وApp Privacy، والتصنيف العمري.

## الخطوات

1. في App Store Connect افتح **موجة** (Apple ID `6838544206`).
2. اضغط **(+)** بجانب **iOS App**، واكتب `1.3`، ثم Create. تُنسخ بيانات 1.2 تلقائيًا.
3. **What's New in This Version**: الصق النصين أدناه، العربي للعربية والإنجليزي للإنجليزية.
4. **Build**: اختر `34`.
5. **App Review Information → Notes**: استبدل فقرة «What is new in 1.2» بالفقرة أدناه، وأبقِ بقية النص.
6. **Version Release**: `Manually release this version`.
7. Save، ثم **Add for Review**، ثم **Submit for Review**.

## 1. الإصدار والبناء

| الحقل | القيمة |
|---|---|
| Version | `1.3` |
| Build | `34` |
| رُفع إلى TestFlight | 28 نوفمبر 2026 |
| جُرّب | 28 نوفمبر 2026: مكالمة من آيفون إلى أندرويد اكتملت |

ما فيه:
- المحاولة الواحدة للمكالمة 12 ثانية بدل 30، فلا ينتظر المستخدم دقيقة عند تعذّر الاتصال.
- رسالة أوضح عند تعذّر الاتصال المباشر: تطلب من أحد الطرفين تبديل الشبكة.
- خوادم مساعدة الاتصال (STUN) تأتي من خادم موجة، فتتغير دون تحديث للتطبيق.

## 2. What's New in This Version

Arabic:

```
• المكالمات أسرع في إظهار النتيجة: إن تعذّر الاتصال تعرف ذلك خلال ثوانٍ بدل دقيقة.
• رسالة أوضح عند تعذّر الاتصال المباشر، مع ما يمكنك فعله.
• تحسينات في موثوقية المكالمات.
```

English (U.S.):

```
• Calls show the result sooner: if a call cannot connect, you know within seconds instead of a minute.
• A clearer message when a direct connection is not possible, with what you can do about it.
• Call reliability improvements.
```

## 3. App Review Notes (الفقرة البديلة)

```
What is new in 1.3:
- Each call attempt now waits 12 seconds instead of 30, so a call that cannot connect ends sooner.
- A clearer message when no direct path exists between the two networks, asking one person to switch networks.
- The list of STUN servers is now provided by our server's configuration endpoint instead of being built into the app. It remains STUN only: audio still never passes through our server.
```

## 4. بعد موافقة Apple

1. اضغط Release.
2. بعد أن تظهر 1.3 في App Store، يمكن رفع التحديث الإلزامي إلى `34` (اختياري: 1.2 و1.3 تعملان معًا).
