import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { partition } from 'es-toolkit';
import { Button } from '../../components/ui/button';
import { ConfirmDialog } from '../../components/ui/confirm-dialog';
import {
    EMPTY_EVALUATION_POLICY,
    EVALUATION_KIND_ORDER,
    clampKindPolicy,
    countPolicyChanges,
    diffKindPolicies,
    isDevoirKind,
    kindSupport,
    resolveAllKindPolicies,
} from '../../domain/evaluations/evaluationPolicy';
import type { EvaluationKindKey, EvaluationKindPolicy } from '../../types';
import { fetchAdminEvaluationPolicy, saveAdminEvaluationPolicy, type AdminEvaluationPolicyState } from '../api';
import { DOCUMENT_OPTIONS, EMPTY_STATE, FEEDBACK_COPY, FIELDS, KIND_COPY, previewFor, type Draft, type EvaluationPolicyManagerProps } from './evaluationPolicyModel';
import './evaluationPolicy.css';

/*
 * POLITIQUE DU CONTRÔLE CONTINU — la direction décide, nature par nature, ce que
 * le cahier transmet à la feuille « Contrôle continu et activités » et ce que
 * l'enseignant y peut faire : contenu, liste d'élèves, retours, notes, absents.
 *
 * Deux portées, comme l'horaire des séances : une politique GÉNÉRALE (écarts aux
 * valeurs historiques) et, par compte, des écarts propres à ce compte. Chaque
 * carte montre en direct la ligne que verra l'enseignant : on règle en voyant.
 */


interface ToggleProps {
    label: string;
    sub?: string;
    checked: boolean;
    disabled?: boolean;
    onChange: (next: boolean) => void;
}

const Toggle: React.FC<ToggleProps> = ({ label, sub, checked, disabled, onChange }) => (
    <Button
        type="button"
        variant="ghost"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="policy-toggle h-auto justify-start whitespace-normal"
    >
        <span className="policy-toggle__rail" aria-hidden="true" />
        <span className="policy-toggle__text">
            {label}
            {sub && <span className="policy-toggle__sub">{sub}</span>}
        </span>
    </Button>
);

export const EvaluationPolicyManager: React.FC<EvaluationPolicyManagerProps> = ({ onBack, phone }) => {
    const [state, setState] = useState<AdminEvaluationPolicyState>(EMPTY_STATE);
    const [draft, setDraft] = useState<Draft>(() => resolveAllKindPolicies(EMPTY_EVALUATION_POLICY));
    const [draftCustom, setDraftCustom] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);

    const applyState = useCallback((result: AdminEvaluationPolicyState) => {
        setState(result);
        setDraft(resolveAllKindPolicies(result.evaluationPolicy));
        setDraftCustom(Boolean(phone && countPolicyChanges(result.assignment) > 0));
    }, [phone]);

    const load = useCallback(async () => {
        setIsLoading(true);
        setError(null);
        try {
            applyState(await fetchAdminEvaluationPolicy(phone));
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Chargement de la politique impossible.');
        } finally {
            setIsLoading(false);
        }
    }, [applyState, phone]);

    useEffect(() => { void load(); }, [load]);

    const stored = useMemo(() => resolveAllKindPolicies(state.evaluationPolicy), [state.evaluationPolicy]);
    // Valeur de référence : les défauts (page générale) ou la politique générale (page d'un compte).
    const reference = useMemo(
        () => resolveAllKindPolicies(phone ? state.globalEvaluationPolicy : EMPTY_EVALUATION_POLICY),
        [phone, state.globalEvaluationPolicy],
    );
    const storedCustom = Boolean(phone && countPolicyChanges(state.assignment) > 0);
    const inheriting = Boolean(phone && !draftCustom);
    const locked = isLoading || isSaving || inheriting;

    const same = (left: EvaluationKindPolicy, right: EvaluationKindPolicy) => FIELDS.every(field => left[field] === right[field]);
    const changedKinds = EVALUATION_KIND_ORDER.filter(kind => !same(draft[kind], stored[kind]));
    const changed = changedKinds.length > 0 || (phone ? draftCustom !== storedCustom : false);
    const version = phone ? state.assignment?.version ?? 0 : state.globalEvaluationPolicy.version;
    const updatedAt = phone ? state.assignment?.updatedAt : state.globalEvaluationPolicy.updatedAt;

    const update = (kind: EvaluationKindKey, patch: Partial<EvaluationKindPolicy>) => {
        setMessage(null);
        setDraft(current => ({ ...current, [kind]: clampKindPolicy(kind, { ...current[kind], ...patch }) }));
    };

    const resetDraft = () => {
        setDraft(stored);
        setDraftCustom(storedCustom);
        setError(null);
        setMessage(null);
    };

    const useDefaults = () => {
        setMessage(null);
        setDraft(reference);
    };

    const chooseSource = (custom: boolean) => {
        setMessage(null);
        setDraftCustom(custom);
        // Revenir à la politique générale montre ce que le compte suivra réellement.
        if (!custom) setDraft(resolveAllKindPolicies(state.globalEvaluationPolicy));
        else setDraft(stored);
    };

    const publish = async () => {
        setConfirmOpen(false);
        if (!changed || isSaving) return;
        setIsSaving(true);
        setError(null);
        setMessage(null);
        try {
            const overrides = inheriting
                ? {}
                : diffKindPolicies(draft, phone ? state.globalEvaluationPolicy : EMPTY_EVALUATION_POLICY);
            const result = await saveAdminEvaluationPolicy(overrides, version, phone);
            applyState(result);
            setMessage(phone
                ? inheriting
                    ? 'Ce compte suit désormais la politique générale.'
                    : 'Politique personnalisée publiée. Le compte l’appliquera à sa prochaine synchronisation.'
                : 'Politique générale publiée. Les comptes l’appliqueront à leur prochaine synchronisation.');
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Publication impossible.');
        } finally {
            setIsSaving(false);
        }
    };

    const stats = useMemo(() => {
        const kinds = EVALUATION_KIND_ORDER;
        return {
            transmitted: kinds.filter(kind => draft[kind].transmit).length,
            continuous: kinds.filter(kind => draft[kind].continuous).length,
            students: kinds.filter(kind => draft[kind].students).length,
            graded: kinds.filter(kind => draft[kind].grades).length,
        };
    }, [draft]);

    const [continuousKinds, otherKinds] = useMemo(
        () => partition(EVALUATION_KIND_ORDER, kind => draft[kind].continuous),
        [draft],
    );

    const renderCard = (kind: EvaluationKindKey) => {
        const policy = draft[kind];
        const support = kindSupport(kind);
        const copy = KIND_COPY[kind];
        const kindChanged = !same(policy, stored[kind]);
        const differs = !same(policy, reference[kind]);
        const preview = previewFor(kind, policy);
        const detail = policy.students
            ? [policy.feedback ? FEEDBACK_COPY[support.feedback] : null, policy.grades ? 'Note /20' : null].filter(Boolean).join(' · ')
            : '';
        return (
            <article key={kind} className="policy-card" data-changed={kindChanged ? 'true' : undefined} data-kind={kind}>
                <header className="policy-card__head">
                    <h3 className="policy-card__name">{copy.name}</h3>
                    <span className="policy-card__note">{copy.note}</span>
                    {differs && !inheriting ? (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => update(kind, reference[kind])}
                            className="policy-badge min-h-11 cursor-pointer"
                            title={phone ? 'Revenir à la politique générale pour cette nature' : 'Revenir aux valeurs par défaut pour cette nature'}
                        >
                            Rétablir
                        </Button>
                    ) : (
                        <span className="policy-badge" data-tone="muted">{phone ? 'Politique générale' : 'Par défaut'}</span>
                    )}
                </header>

                <div className="policy-grid" role="group" aria-label={`Réglages : ${copy.name}`}>
                    <Toggle
                        label="Transmis à la feuille"
                        sub={isDevoirKind(kind) ? 'Depuis le cahier' : 'Cahier ou remarque'}
                        checked={policy.transmit}
                        disabled={locked}
                        onChange={transmit => update(kind, { transmit })}
                    />
                    <Toggle
                        label="Contrôle continu"
                        sub={policy.continuous ? 'Devoirs et évaluations' : 'Activités pédagogiques'}
                        checked={policy.continuous}
                        disabled={locked}
                        onChange={continuous => update(kind, { continuous })}
                    />
                    <Toggle
                        label="Liste d’élèves"
                        checked={policy.students}
                        disabled={locked}
                        onChange={students => update(kind, { students })}
                    />
                    <Toggle
                        label="Retours par élève"
                        sub={FEEDBACK_COPY[support.feedback]}
                        checked={policy.feedback}
                        disabled={locked || !policy.students}
                        onChange={feedback => update(kind, { feedback })}
                    />
                    <Toggle
                        label="Notes /20"
                        sub={support.grades ? undefined : 'Non disponible'}
                        checked={policy.grades}
                        disabled={locked || !support.grades || !policy.feedback}
                        onChange={grades => update(kind, { grades })}
                    />
                    <Toggle
                        label="Absents"
                        sub={support.absences ? undefined : 'Non disponible'}
                        checked={policy.absences}
                        disabled={locked || !support.absences}
                        onChange={absences => update(kind, { absences })}
                    />
                    {support.correction && (
                        <Toggle
                            label="Correction du devoir"
                            sub={policy.transmit ? 'Date « Corrigé le … » sur la feuille' : 'Suit la transmission du devoir'}
                            checked={policy.correction}
                            disabled={locked || !policy.transmit}
                            onChange={correction => update(kind, { correction })}
                        />
                    )}
                    <div className="policy-document">
                        <span className="policy-document__label" id={`policy-doc-${kind}`}>Contenu (sujet, corrigé)</span>
                        <div className="policy-seg" role="radiogroup" aria-labelledby={`policy-doc-${kind}`}>
                            {DOCUMENT_OPTIONS.map(option => (
                                <Button
                                    key={option.value}
                                    type="button"
                                    variant={policy.document === option.value ? 'secondary' : 'ghost'}
                                    size="sm"
                                    role="radio"
                                    aria-checked={policy.document === option.value}
                                    disabled={locked}
                                    onClick={() => update(kind, { document: option.value })}
                                >
                                    {option.label}
                                </Button>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="policy-preview" aria-label="Aperçu de la ligne enseignant">
                    <span className="policy-preview__label">Ligne enseignant</span>
                    {preview.length === 0
                        ? <span className="policy-preview__empty">Aucune commande : date et suppression seulement</span>
                        : preview.map(item => (
                            <span key={item.label} className="ev-action" data-filled={item.filled} aria-hidden="true">{item.label}</span>
                        ))}
                    {detail && <span className="policy-preview__empty">{detail}</span>}
                    {support.correction && policy.transmit && policy.correction && <span className="policy-preview__empty">Date de correction : « Corrigé le … »</span>}
                    {support.correction && policy.transmit && !policy.correction && <span className="policy-preview__empty">Correction non datée sur la feuille</span>}
                    {!policy.transmit && <span className="policy-preview__empty">Reste dans le cahier, non transmis</span>}
                </div>
            </article>
        );
    };

    return (
        <div className="policy-page mx-auto min-h-dvh max-w-5xl space-y-5 p-4 sm:p-8">
            <Button type="button" variant="outline" onClick={onBack} className="min-h-11 rounded-xl bg-card px-4 text-sm font-bold text-foreground">
                ← Retour
            </Button>

            <header className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7">
                <p className="text-[11px] font-black uppercase tracking-[0.18em] text-primary">{phone ? `Compte ${phone}` : 'Politique générale'}</p>
                <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">{phone ? 'Contrôle continu du compte' : 'Contrôle continu et activités'}</h1>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
                    {phone
                        ? 'Choisissez si cet enseignant suit la politique générale ou ses propres réglages, nature par nature.'
                        : 'Pour chaque nature d’élément du cahier de textes, décidez ce qui est transmis à la feuille « Contrôle continu et activités » et ce que l’enseignant peut y faire. Les données déjà saisies ne sont jamais supprimées.'}
                </p>
            </header>

            {error && <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive">{error}</div>}
            {message && <div role="status" className="rounded-xl border border-success/25 bg-success/10 px-4 py-3 text-sm font-semibold text-success">{message}</div>}

            {phone && (
                <div className="grid grid-cols-2 gap-2 rounded-2xl bg-muted p-1.5" role="radiogroup" aria-label="Source de la politique">
                    <Button type="button" variant={!draftCustom ? 'secondary' : 'ghost'} role="radio" aria-checked={!draftCustom} onClick={() => chooseSource(false)} disabled={isLoading || isSaving}
                        className={`min-h-11 rounded-xl px-3 text-xs font-black ${!draftCustom ? 'bg-card text-primary shadow-sm hover:bg-card' : 'text-muted-foreground hover:text-foreground'}`}>
                        Politique générale
                    </Button>
                    <Button type="button" variant={draftCustom ? 'secondary' : 'ghost'} role="radio" aria-checked={draftCustom} onClick={() => chooseSource(true)} disabled={isLoading || isSaving}
                        className={`min-h-11 rounded-xl px-3 text-xs font-black ${draftCustom ? 'bg-card text-primary shadow-sm hover:bg-card' : 'text-muted-foreground hover:text-foreground'}`}>
                        Personnalisée
                    </Button>
                </div>
            )}

            <section className="policy-summary" aria-label="Synthèse">
                <div className="policy-stat"><span className="policy-stat__value">{stats.transmitted}</span><span className="policy-stat__label">natures transmises</span></div>
                <div className="policy-stat"><span className="policy-stat__value">{stats.continuous}</span><span className="policy-stat__label">en contrôle continu</span></div>
                <div className="policy-stat"><span className="policy-stat__value">{stats.students}</span><span className="policy-stat__label">avec liste d’élèves</span></div>
                <div className="policy-stat"><span className="policy-stat__value">{stats.graded}</span><span className="policy-stat__label">avec notes</span></div>
            </section>

            {isLoading ? (
                <div className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground" role="status">Chargement de la politique…</div>
            ) : (
                <>
                    <section className="space-y-3" aria-labelledby="policy-continuous">
                        <div>
                            <h2 id="policy-continuous" className="policy-family__title">Devoirs et évaluations</h2>
                            <p className="policy-family__hint">Traités comme contrôle continu : ils ouvrent la feuille de l’enseignant.</p>
                        </div>
                        {continuousKinds.length === 0
                            ? <p className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">Aucune nature n’est traitée comme contrôle continu.</p>
                            : continuousKinds.map(renderCard)}
                    </section>

                    <section className="space-y-3" aria-labelledby="policy-others">
                        <div>
                            <h2 id="policy-others" className="policy-family__title">Activités pédagogiques</h2>
                            <p className="policy-family__hint">Elles racontent l’année de la classe sans entrer dans le contrôle continu.</p>
                        </div>
                        {otherKinds.length === 0
                            ? <p className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">Toutes les natures sont traitées comme contrôle continu.</p>
                            : otherKinds.map(renderCard)}
                    </section>
                </>
            )}

            <div className="policy-bar" role="region" aria-label="Publication">
                <p className="policy-bar__text">
                    {changed
                        ? `${changedKinds.length || 1} modification${(changedKinds.length || 1) > 1 ? 's' : ''} non publiée${(changedKinds.length || 1) > 1 ? 's' : ''}`
                        : 'Aucune modification en attente'}
                    <small>Version {version}{updatedAt ? ` · publiée le ${new Date(updatedAt).toLocaleString('fr-FR')}` : ' · valeurs par défaut'}</small>
                </p>
                <Button type="button" variant="outline" onClick={resetDraft} disabled={!changed || isSaving} className="min-h-11 rounded-xl">Annuler</Button>
                {!inheriting && (
                    <Button type="button" variant="outline" onClick={useDefaults} disabled={isLoading || isSaving} className="min-h-11 rounded-xl">
                        {phone ? 'Suivre la politique générale' : 'Valeurs par défaut'}
                    </Button>
                )}
                <Button type="button" onClick={() => setConfirmOpen(true)} disabled={!changed || isLoading || isSaving} className="min-h-11 rounded-xl">
                    {isSaving ? 'Publication…' : phone ? 'Publier pour ce compte' : 'Publier pour tous les comptes'}
                </Button>
            </div>

            <ConfirmDialog
                open={confirmOpen}
                onOpenChange={setConfirmOpen}
                title="Publier cette politique ?"
                description={phone
                    ? inheriting
                        ? `Le compte ${phone} suivra de nouveau la politique générale.`
                        : `Seul le compte ${phone} appliquera ces réglages. Les données déjà saisies restent visibles.`
                    : 'Tous les comptes sans réglages propres appliqueront cette politique à leur prochaine synchronisation. Les données déjà saisies restent visibles.'}
                confirmLabel="Publier"
                variant="default"
                onConfirm={() => void publish()}
            />
        </div>
    );
};
