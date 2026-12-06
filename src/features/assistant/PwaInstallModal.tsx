import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { AppLocale } from '@/types';
import type { PwaPlatform } from '@/infrastructure/device/pwaInstall';

interface PwaInstallModalProps {
  open: boolean;
  locale: AppLocale;
  platform: PwaPlatform;
  onClose: () => void;
  onConfirmInstalled: () => void;
}

const GUIDE_COPY = {
  fr: {
    title: 'Installer Apprendre les maths',
    subtitle: 'Accédez à vos cahiers en plein écran et hors connexion directement depuis votre écran d’accueil.',
    iosTab: 'iPhone / iPad (Safari)',
    androidTab: 'Android / Navigateur',
    iosSteps: [
      'Appuyez sur l’icône Partager (carré avec flèche vers le haut) dans la barre de Safari.',
      'Faites défiler le menu et sélectionnez « Sur l’écran d’accueil ».',
      'Appuyez sur « Ajouter » en haut à droite pour terminer l’installation.',
    ],
    androidSteps: [
      'Appuyez sur le menu du navigateur (⋮ en haut à droite).',
      'Sélectionnez « Installer l’application » ou « Ajouter à l’écran d’accueil ».',
      'Confirmez l’installation pour créer le raccourci hors ligne.',
    ],
    confirmInstalled: 'J’ai installé l’application',
    close: 'Fermer',
  },
  ar: {
    title: 'تثبيت تطبيق «Apprendre les maths»',
    subtitle: 'افتح دفاتر نصوصك وحصصك بملء الشاشة وبدون اتصال بالإنترنت مباشرة من الشاشة الرئيسية.',
    iosTab: 'آيفون / آيباد (Safari)',
    androidTab: 'أندرويد / المتصفح',
    iosSteps: [
      'اضغط على زر المشاركة (المربع الذي يخرج منه سهم للأعلى) في شريط متصفح Safari.',
      'مرّر لأسفل القائمة واختر «إضافة إلى الشاشة الرئيسية» (Sur l’écran d’accueil).',
      'اضغط على «إضافة» (Ajouter) في الأعلى لإتمام تثبيت التطبيق.',
    ],
    androidSteps: [
      'اضغط على قائمة المتصفح (⋮ في أعلى الشاشة).',
      'اختر «تثبيت التطبيق» (Installer l’application) أو «الإضافة إلى الشاشة الرئيسية».',
      'أكّد التثبيت ليظهر التطبيق مباشرة على شاشاتك ويعمل دون اتصال.',
    ],
    confirmInstalled: 'تم تثبيت التطبيق',
    close: 'إغلاق',
  },
  en: {
    title: 'Install Apprendre les maths',
    subtitle: 'Access your lesson notebooks full-screen and offline directly from your Home Screen.',
    iosTab: 'iPhone / iPad (Safari)',
    androidTab: 'Android / Browser',
    iosSteps: [
      'Tap the Share icon (square with an upward arrow) in the Safari toolbar.',
      'Scroll down and tap “Add to Home Screen”.',
      'Tap “Add” in the top corner to complete installation.',
    ],
    androidSteps: [
      'Tap the browser menu icon (⋮ in the top corner).',
      'Select “Install app” or “Add to Home screen”.',
      'Confirm to install the offline application on your device.',
    ],
    confirmInstalled: 'I installed the application',
    close: 'Close',
  },
} as const;

export function PwaInstallModal({
  open,
  locale,
  platform,
  onClose,
  onConfirmInstalled,
}: PwaInstallModalProps) {
  const [activeTab, setActiveTab] = useState<'ios' | 'android'>(platform === 'ios' ? 'ios' : 'android');

  useEffect(() => {
    setActiveTab(platform === 'ios' ? 'ios' : 'android');
  }, [platform, open]);

  const copy = GUIDE_COPY[locale];
  const steps = activeTab === 'ios' ? copy.iosSteps : copy.androidSteps;
  const dir = locale === 'ar' ? 'rtl' : 'ltr';

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent dir={dir} lang={locale} closeLabel={copy.close} className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            <img
              src="/icons/apple-touch-icon-180.png"
              alt=""
              width={40}
              height={40}
              className="size-10 shrink-0 rounded-md border border-border object-cover"
            />
            <span className="min-w-0">{copy.title}</span>
          </DialogTitle>
          <DialogDescription>{copy.subtitle}</DialogDescription>
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(val) => setActiveTab(val as 'ios' | 'android')}
          dir={dir}
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="ios" className="text-xs">
              {copy.iosTab}
            </TabsTrigger>
            <TabsTrigger value="android" className="text-xs">
              {copy.androidTab}
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <ol className="space-y-2.5">
          {steps.map((step, index) => (
            <li
              key={index}
              className="flex items-start gap-3 rounded-md border border-border bg-muted/40 p-3 text-xs leading-relaxed text-foreground"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                {index + 1}
              </span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>

        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              {copy.close}
            </Button>
          </DialogClose>
          <Button type="button" onClick={onConfirmInstalled}>
            {copy.confirmInstalled}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
