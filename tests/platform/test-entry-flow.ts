import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  authRouteHash,
  resolveAuthRoute,
} from "../../src/features/auth/authNavigation";
import { createLongPress, type PressClock } from "../../src/platform/longPress";
import { latestClassOpening } from "../../src/infrastructure/storage/classOpening";
import { assertValidClasses } from "../../api/_lib/validate";
import {
  applyRegistrationSetup,
  registrationSetupFromDraft,
  type RegistrationDraft,
} from "../../src/features/auth/registrationSetup";
import { CLASS_LEVELS_BY_CYCLE, classLevelGroupsForCycle } from "../../src/constants";
import { switchAccountWorkspace } from "../../src/infrastructure/storage/accountWorkspace";
import { claimCurrentSessionAutoOpen, markCurrentSessionHandled, sessionClaimedByClass } from "../../src/infrastructure/notifications/currentSessionNavigation";

test("dernière ouverture : une ancienne synchronisation ne fait pas reculer la date", () => {
  assert.equal(
    latestClassOpening("2026-08-30T08:00:00Z", "2026-08-31T08:00:00Z"),
    "2026-08-31T08:00:00.000Z",
  );
  assert.equal(latestClassOpening(undefined, "bad"), undefined);
});
test("API : conserve la date valide et ignore une valeur invalide", () => {
  const item = {
    id: "class-a",
    name: "1AC 1",
    subject: "Mathématiques",
    lastOpenedAt: "2026-08-31T08:00:00Z",
  };
  assert.equal(
    Reflect.get(assertValidClasses([item])[0], "lastOpenedAt"),
    "2026-08-31T08:00:00.000Z",
  );
  assert.equal(
    Reflect.get(
      assertValidClasses([{ ...item, lastOpenedAt: "bad" }])[0],
      "lastOpenedAt",
    ),
    undefined,
  );
});

test("séance en cours : ouverture automatique unique pour préserver le retour navigateur", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
  assert.equal(claimCurrentSessionAutoOpen("teacher-test", "2026-09-08:c1-480-540", storage), true);
  assert.equal(claimCurrentSessionAutoOpen("teacher-test", "2026-09-08:c1-480-540", storage), false);
  assert.equal(claimCurrentSessionAutoOpen("teacher-test", "2026-09-08:c1-540-600", storage), true);
  assert.equal(claimCurrentSessionAutoOpen("teacher-test", "", storage), false);
});

test("séance en cours : ouvrir la classe à la main ne bloque plus le retour navigateur", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
  const slot = "2026-09-21:c7-480-540";
  // L'enseignant ouvre la classe lui-même pendant la séance…
  markCurrentSessionHandled("teacher-manual", slot, storage);
  // …puis revient au tableau de bord : l'ouverture automatique ne le renvoie pas dedans.
  assert.equal(claimCurrentSessionAutoOpen("teacher-manual", slot, storage), false);
  // La séance suivante reste, elle, éligible à l'ouverture automatique.
  assert.equal(claimCurrentSessionAutoOpen("teacher-manual", "2026-09-21:c7-540-600", storage), true);
});

test("séance en cours : seule la classe DE LA SÉANCE consomme la réclamation", () => {
  const session = { key: "2026-09-14:B-600-660", classIds: ["B"] };
  // Le cahier de la séance consomme la réclamation (pas de réouverture forcée
  // après un retour au tableau de bord)…
  assert.equal(sessionClaimedByClass("B", session), true);
  // …mais travailler dans le cahier d'une AUTRE classe pendant que la séance
  // démarre ne la consomme pas : sinon les 2ᵉ et 3ᵉ séances de la journée ne
  // s'ouvrent plus jamais.
  assert.equal(sessionClaimedByClass("A", session), false);
  assert.equal(sessionClaimedByClass(undefined, session), false);
  assert.equal(sessionClaimedByClass("B", { key: "", classIds: ["B"] }), false);
  assert.equal(sessionClaimedByClass("B", { key: "", classIds: [] }), false);
});

test("retour au tableau de bord : bouton de l'éditeur câblé et séance marquée par la bonne classe", () => {
  const app = readFileSync("src/app/App.tsx", "utf8");
  // L'en-tête de l'éditeur porte « Retour aux classes » : sans `onBack`, la barre
  // d'onglets étant masquée dans l'éditeur, l'accueil devient inatteignable.
  assert.match(
    app,
    /<Editor classInfo=\{backgroundClass\}[^>]*onBack=\{handleBackToDashboard\}/,
    "Le bouton « Retour aux classes » doit être câblé dans l'éditeur",
  );
  // Un cahier ouvert par lien profond (notification) ou par rechargement direct
  // vaut pour la séance : revenir à l'accueil ne doit pas rouvrir la classe.
  assert.match(
    app,
    /if \(view !== 'editor'\) return;\s*\n\s*markSessionHandledFor\(activeClass\?\.id\)/,
    "Le cahier de la séance la marque comme traitée",
  );
  // La garde de classe est obligatoire : sans elle, rester dans le cahier de
  // 08 h pendant que la séance de 09 h démarre consommait la séance de 09 h.
  assert.match(
    app,
    /const markSessionHandledFor = useCallback\(\(classId: string \| undefined\)[\s\S]{0,200}sessionClaimedByClass\(classId, session\)/,
    "Le marquage exige que la classe ouverte soit celle de la séance",
  );
  assert.doesNotMatch(
    app,
    /markCurrentSessionHandled\(sessionClaimRef\.current\.scope/,
    "Plus aucun marquage inconditionnel de la séance en cours",
  );
  assert.doesNotMatch(
    app,
    /claimCurrentSessionAutoOpen\(/,
    "La séance en cours ne force jamais l'ouverture automatique du cahier de la classe",
  );
  assert.match(
    app,
    /wasInEditorRef[\s\S]{0,240}flushPush\(\)/,
    "Quitter l'éditeur déclenche l'envoi immédiat des modifications en attente vers le cloud",
  );
});

test("nouveau visiteur : connexion immédiate et inscription après préparation", () => {
  assert.deepEqual(resolveAuthRoute("", false), {
    view: "auth",
    mode: "login",
  });
  assert.equal(resolveAuthRoute("#register", false).view, "onboarding");
  assert.equal(resolveAuthRoute("#register", true).view, "auth");
  assert.equal(resolveAuthRoute("#start", false).view, "onboarding");
  assert.equal(authRouteHash("onboarding", "register"), "#start");
});
test("connexion directe conservée ; ancien lien preview encore reconnu", () => {
  assert.deepEqual(resolveAuthRoute("", false), {
    view: "auth",
    mode: "login",
  });
  assert.deepEqual(resolveAuthRoute("#login", true), {
    view: "auth",
    mode: "login",
  });
  assert.equal(resolveAuthRoute("#preview", false).view, "onboarding");
  assert.equal(resolveAuthRoute("#onboarding", false).view, "onboarding");
  assert.equal(resolveAuthRoute("#landing", false).view, "auth");
  assert.deepEqual(resolveAuthRoute("#reset", false), { view: "auth", mode: "reset" });
  assert.equal(authRouteHash("auth", "reset"), "#reset");
});
test("routes d’entrée : liens anciens, routes inconnues et retour canonique", () => {
  for (const hash of ["", "#landing", "#unknown", "#classes", "#login"]) {
    assert.deepEqual(resolveAuthRoute(hash, false), { view: "auth", mode: "login" });
  }
  for (const prepared of [false, true]) {
    for (const hash of ["#start", "#onboarding", "#preview", "#register", "#login", "#landing"]) {
      const route = resolveAuthRoute(hash, prepared);
      assert.deepEqual(resolveAuthRoute(authRouteHash(route.view, route.mode), prepared), route);
    }
  }
});
const point = {
  pointerId: 1,
  pointerType: "touch",
  clientX: 20,
  clientY: 20,
  isPrimary: true,
  button: 0,
};
const draft: RegistrationDraft = {
  cycle: "college",
  levelGroup: "",
  level: CLASS_LEVELS_BY_CYCLE.college[0],
  subject: "Mathématiques",
  group: "3",
};
test("inscription : groupe arabe normalisé et préparation marquée terminée", () => {
  const value = registrationSetupFromDraft({ ...draft, group: "٣" }, "ar");
  assert.ok(value);
  assert.equal(value.className, `${draft.level} 3`);
  assert.equal(value.preparationCompleted, true);
  assert.equal(value.applicationLocale, "ar");
});
test("inscription : zéro, groupe vide et parcours incomplet sont refusés", () => {
  for (const patch of [
    { group: "0" },
    { group: "" },
    { group: "100" },
    { cycle: "" as const },
    { level: "" },
    { subject: "" },
  ]) {
    assert.equal(
      registrationSetupFromDraft({ ...draft, ...patch }, "fr"),
      null,
    );
  }
});
test("inscription : changement de cycle ne conserve pas un niveau incompatible", () => {
  assert.equal(
    registrationSetupFromDraft({ ...draft, cycle: "lycee" }, "fr"),
    null,
  );
  const branch = classLevelGroupsForCycle("lycee")[0];
  assert.ok(
    registrationSetupFromDraft(
      {
        ...draft,
        cycle: "lycee",
        levelGroup: branch.key,
        level: branch.levels[0],
      },
      "fr",
    ),
  );
});
test("inscription : matières invalides et niveaux inventés sont refusés", () => {
  assert.equal(
    registrationSetupFromDraft({ ...draft, subject: "__invalid__" }, "fr"),
    null,
  );
  assert.equal(
    registrationSetupFromDraft({ ...draft, level: "__invalid__" }, "fr"),
    null,
  );
});
function gesture() {
  let pending: (() => void) | null = null;
  let holds = 0;
  const clock: PressClock = {
    start: (callback) => {
      pending = callback;
      return 1;
    },
    stop: () => {
      pending = null;
    },
  };
  const press = createLongPress(() => holds++, clock);
  return {
    press,
    fire: () => {
      const action = pending;
      pending = null;
      action?.();
    },
    holds: () => holds,
    pending: () => Boolean(pending),
  };
}
test("appui prolongé : paramètres une fois et clic suivant supprimé", () => {
  const g = gesture();
  g.press.start(point);
  g.fire();
  g.press.end();
  assert.equal(g.holds(), 1);
  assert.equal(g.press.consumeClick(), true);
  assert.equal(g.press.consumeClick(), false);
});
test("toucher simple ouvre le cahier sans ouvrir les paramètres", () => {
  const g = gesture();
  g.press.start(point);
  g.press.end();
  g.fire();
  assert.equal(g.holds(), 0);
  assert.equal(g.press.consumeClick(), false);
});
test("défilement, annulation et multi-touch ne déclenchent pas de paramètres", () => {
  for (const cancel of [
    (g: ReturnType<typeof gesture>) => g.press.move({ ...point, clientY: 40 }),
    (g: ReturnType<typeof gesture>) => g.press.cancel(),
    (g: ReturnType<typeof gesture>) =>
      g.press.start({ ...point, isPrimary: false }),
  ]) {
    const g = gesture();
    g.press.start(point);
    cancel(g);
    g.fire();
    assert.equal(g.holds(), 0);
    assert.equal(g.pending(), false);
  }
});
test("souris inchangée ; stylet reconnu ; démontage nettoie la minuterie", () => {
  const g = gesture();
  g.press.start({ ...point, pointerType: "mouse" });
  g.fire();
  assert.equal(g.holds(), 0);
  g.press.start({ ...point, pointerType: "pen" });
  g.fire();
  assert.equal(g.holds(), 1);
  g.press.start(point);
  g.press.dispose();
  g.fire();
  assert.equal(g.holds(), 1);
});
test("menu contextuel natif après appui : pas de double ouverture", () => {
  const g = gesture();
  g.press.start(point);
  g.fire();
  g.press.context();
  assert.equal(g.holds(), 1);
  g.press.start(point);
  g.press.context();
  g.fire();
  assert.equal(g.holds(), 2);
});
test("préparation terminée : cahier et checklist, pas de deuxième onboarding", () => {
  const values = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return values.size;
    },
    key: (index) => [...values.keys()][index] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
    clear: () => values.clear(),
  };
  switchAccountWorkspace("0600000001", { storage });
  const id = applyRegistrationSetup(
    {
      cycle: "college",
      className: "1AC 1",
      subject: "Mathématiques",
      applicationLocale: "ar",
      firstTitle: "الدوال",
      preparationCompleted: true,
    },
    "0600000001",
    storage,
  );
  assert.ok(id);
  const config = JSON.parse(storage.getItem("appConfig_v1")!);
  assert.equal(config.hasCompletedWelcome, true);
  assert.equal(config.showGettingStarted, true);
  // Contenu PERSONNEL saisi à l'inscription : aucun diagnostic imposé, le chapitre ouvre le cahier.
  assert.equal(
    JSON.parse(storage.getItem("classData_v1_" + id)!).lessonsData.some((item: { type: string }) => item.type === "evaluation_diagnostic"),
    false,
  );
  assert.equal(
    JSON.parse(storage.getItem("classData_v1_" + id)!).lessonsData[0].title,
    "الدوال",
  );
});
