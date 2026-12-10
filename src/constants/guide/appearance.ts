import { chapter } from './model';

export const appearance = chapter('appearance', ['profile', 'math', 'print'], {
    title: 'Personnaliser l’apparence',
    summary: 'Choisissez un thème, un mode clair ou sombre et une taille de texte confortables pour votre écran.',
    image: { key: 'appearance', caption: 'Les réglages d’apparence : thème, mode d’affichage et taille du texte.' },
    keywords: 'apparence thème albâtre ardoise minérale manuscrit nuit d’encre épure révision couleurs sombre clair taille du texte contraste lisibilité vidéoprojecteur police titres',
    sections: [
      {
        title: 'Configuration de l’environnement de lecture',
        steps: [
          'Dans Paramètres → Apparence, choisissez l’un des sept thèmes : Albâtre (par défaut), Ardoise, Minérale, Manuscrit, Nuit d’encre, Épure ou Révision. Chaque carte montre le thème en clair et en sombre.',
          'Un thème change les couleurs et la police des titres de l’interface. Le tableau du cahier et l’impression gardent toujours la même typographie.',
          'Choisissez ensuite le mode d’affichage : Clair, Sombre (confortable le soir) ou Système. Nuit d’encre passe en sombre quand vous le choisissez ; le clair reste possible.',
          'Ajustez la taille du texte pour une lecture confortable en classe comme à la maison. Chaque changement s’applique immédiatement.',
        ],
      },
      {
        title: 'Visibilité des descriptions et détails didactiques',
        body: 'Les réglages de description à l’écran et à l’impression sont distincts : tout, aucun ou certains types. Masquer une description allège la consultation visuelle sans supprimer son contenu.',
      },
      {
        title: 'Utilisation sur smartphone et tablette',
        body: 'La largeur d’écran, le zoom du navigateur et la taille de texte du système influencent le rendu. Privilégiez le confort visuel : un contraste conforme aux normes WCAG garantit une lecture aisée en classe.',
      },
    ],
  }, {
    title: 'تخصيص المظهر',
    summary: 'اختر السمة ووضع العرض وحجم النص الأنسب للقراءة على شاشتك.',
    image: { key: 'appearance', caption: 'إعدادات المظهر: السمة ووضع العرض وحجم النص.' },
    keywords: 'مظهر سمة ألوان أردواز معدني مخطوط حبر الليل صفاء مراجعة ليلي نهاري خط العناوين تباين مسلاط ضوئي هواتف ذكية وضوح القراءة',
    sections: [
      {
        title: 'ضبط بيئة العرض المريحة',
        steps: [
          'من «الإعدادات» ثم «المظهر»، اختر إحدى السمات السبع: المرمر (الافتراضية)، أردواز، معدني، مخطوط، حبر الليل، صفاء أو مراجعة. تعرض كل بطاقة السمة في الوضعين النهاري والليلي.',
          'تغيّر السمة ألوان الواجهة وخط عناوينها، بينما يحتفظ جدول الدفتر والطباعة دائماً بالخط نفسه.',
          'اختر بعد ذلك وضع العرض: نهاري، ليلي (مريح في المساء) أو تلقائي. تنتقل سمة «حبر الليل» إلى الوضع الليلي عند اختيارها، ويبقى النهاري متاحاً.',
          'اضبط حجم النص لقراءة مريحة في القسم وفي البيت. يُطبَّق كل تغيير فوراً.',
        ],
      },
      {
        title: 'خيارات إظهار وتضمين الأوصاف والتفاصيل',
        body: 'يمكنك ضبط إظهار أو إخفاء نصوص الأوصاف والأنشطة المفصلة على الشاشة أو أثناء الطباعة دون حذف محتواها. يُسهم إخفاء التفاصيل في إعطاء نظرة شمولية سريعة لجدول الحصص مع الاحتفاظ بكافة المعطيات.',
      },
      {
        title: 'الملاءمة مع أجهزة العرض والشاشات الصغيرة',
        body: 'صُممت الواجهة لتلبي متطلبات العرض الصفي عبر المسلاط الضوئي (Data Show) واستعمال الهواتف المحمولة؛ حيث تضمن التباينات المعتمدة قراءة مريحة ودقيقة لجميع عناصر الدفتر.',
      },
    ],
  });
