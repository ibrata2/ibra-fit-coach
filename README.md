# IBRA FIT COACH / مدرّب إبرا

مدرّب تمارين وأكل بالعراقي للبالغين. التطبيق يعمل من الملفات الموجودة داخل الحزمة، لا يحتاج حساباً، ولا يرسل الصور أو القياسات إلى خادم.

## التنزيل

الحزم وملفات التحقق من SHA-256 موجودة ضمن Artifacts في [بناء النسخ على GitHub Actions](https://github.com/ibrata2/ibra-fit-coach/actions/workflows/native-build.yml). اختر أحدث بناء مكتمل. الروابط المؤقتة تحتاج تسجيل الدخول إلى GitHub.

| النظام | الملف | ملاحظات |
| --- | --- | --- |
| أندرويد 8 فما فوق | `IBRA-FIT-COACH-Android.apk` | حزمة اختبار موقّعة. استخدم Android System WebView حديثاً للتحليل المحلي. |
| ويندوز 10/11 ‏x64 | `IBRA-FIT-COACH-Windows-x64.exe` | برنامج محمول غير موقّع رقمياً؛ يحتاج [Microsoft WebView2 Runtime](https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution). |
| آيفون | `IBRA-FIT-COACH-iOS-UNSIGNED.ipa` | حزمة iPhone ARM64 مبنية بـXcode. **غير قابلة للتثبيت** قبل توقيع Apple بملف التهيئة الموافق للجهاز أو قبل توزيعها عبر TestFlight. [شرح Apple](https://developer.apple.com/documentation/xcode/distributing-apps-to-your-development-devices). |

زيارة المستودع لا تعني وجود التطبيق على App Store أو Play Store.

## طريقة الاستخدام

1. أدخل العمر والطول والوزن، ثم اختَر مستواك، المعدات وعدد أيام التمرين.
2. اختَر بناء عضل، تضخيم تدريجي، تنحيف تدريجي، أو «اقترحلي هدف». الاقتراح يوضح السبب وتقرّره أنت.
3. إذا تريد، أضف صور أمام، خلف، يمين ويسار. نموذج MediaPipe يتعرف على نقاط الوقفة محلياً. إذا الصور كافية ومتوافقة بين الجهات، يضيف الكورس إرشادات عملية في الإحماء أو أداء التمرين حسب الوقفة. إذا القياس البصري غير واضح، الخطة تعتمد على بياناتك بدون تخمين. الصور لا تشخّص إصابة ولا تحسب نسبة الدهون ولا تحدد الأكل من المظهر.
4. استلم أسبوع تمارين مفصّل (حركات، تكرارات، مجموعات وأيام راحة) ودليل أكل عملي مناسب للهدف، مع أمثلة وجبات عراقية. سجل الأيام المكتملة محلياً.
5. اضغط **«احذف الصور وخلي الكورس»** عند الانتهاء. الزر يمسح المعاينة من التطبيق فقط؛ الأصل يبقى بمعرضك.

## الخصوصية

الصور ونقاط الوقفة في الذاكرة المؤقتة أثناء الجلسة. لا يكتب التطبيق نسخة منها إلى تخزين الجهاز ولا يرفعها. إغلاق الصفحة أو تحديثها يمحو المعاينات؛ حالة الكورس الأساسية والأيام المكتملة فقط تحفظ محلياً، ويمكن مسحها. ملفات النموذج جزء من الحزمة للتحليل دون اتصال. لا توجد تحليلات زيارات أو مزامنة. هذه إرشادات لياقة عامة للبالغين، ليست تشخيصاً أو علاجاً غذائياً.

## البناء والاختبارات

```sh
node --test tests/*.test.mjs
node scripts/stage-frontend.mjs build/frontend
```

سكريبت التجهيز يحتاج Node.js 22 أو أحدث و`tar`. ينزّل إصدار MediaPipe وموديل Pose Landmarker المقيّدين في السكريبت ويتحقق من SHA-256. التنزيل يحصل وقت البناء فقط؛ ليس من أجهزة المستخدمين.

- Android (Linux): `bash native/android/tools/setup-linux.sh` ثم `bash native/android/build.sh build/frontend ./IBRA-FIT-COACH-Android.apk`. راجع [توقيع أندرويد](native/android/README.md) قبل توزيع تحديثات إنتاجية.
- Windows ‏x64 (Linux cross-build): `bash native/windows/build.sh build/frontend ./IBRA-FIT-COACH-Windows-x64.exe amd64`.
- iOS (macOS/Xcode): `bash native/ios/scripts/build-ipa.sh build/frontend ./ios-dist unsigned`. راجع [خطوات توقيع Apple](native/ios/README.md) لتجهيز نسخة قابلة للتثبيت.
- لاختبار المحرك على الحاسوب فقط: `python3 -m http.server 8000 --bind 127.0.0.1 --directory build/frontend` ثم افتح `http://localhost:8000`.

الأيقونة الأصلية في `assets/app-icon.png`. المحرك يستخدم [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/web_js) والترخيص في [third_party/mediapipe](third_party/mediapipe/LICENSE).
