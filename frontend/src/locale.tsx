import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { words } from './translations';
const extra: Record<string, [string, string]> = {
  actionQueue: ['Votre action est attendue', 'Your action required'], queueEmpty: ['Aucune décision en attente pour vous.', 'No decisions are waiting for you.'],
  owner: ['Responsable', 'Owner'], employee: ['Collaborateur', 'Employee'], sortName: ['Trier par nom', 'Sort by name'],
  offline: ['Vous êtes hors connexion. Les données chargées restent visibles. Les actions reprendront à la reconnexion.', 'You are offline. Loaded data remains visible. Actions resume when you reconnect.'],
  retry: ['Réessayer', 'Try again'], initialEmpty: ['Votre premier parcours commence ici', 'Your first journey starts here'],
  initialHelp: ['Créez une demande pour préparer le matériel et les accès avec l’IT.', 'Create a request to prepare equipment and access with IT.'],
  live: ['Synchronisé avec le serveur', 'Synced with the server'], menu: ['Ouvrir le menu', 'Open menu'],
  arrivals: ['Arrivées', 'Arrivals'], directory: ['Tous les dossiers', 'All cases'],
  savedChecklist: ['Étape enregistrée.', 'Step saved.'], ONBOARDING_STEP_UPDATED: ['Premiers pas mis à jour', 'First steps updated'],
  previousPage: ['Page précédente', 'Previous page'], nextPage: ['Page suivante', 'Next page'],
  openNotifications: ['Ouvrir les notifications', 'Open notifications'], errorLoading: ['Impossible de charger les données', 'Unable to load data'],
  accept: ['Accepter · matériel disponible', 'Accept · equipment available'], hold: ['Mettre en attente', 'Put on hold'],
  sessionRestored: ['Session rétablie. Vous pouvez reprendre votre action.', 'Session restored. You can resume your action.'],
  sessionFailed: ['La session doit être vérifiée avant de continuer.', 'Your session needs to be verified before continuing.'],
  page: ['Page', 'Page'], logoutConfirm: ['Fermer votre session ?', 'Sign out of your session?'],
  logoutHint: ['Les modifications enregistrées restent conservées. Les formulaires non envoyés seront fermés.', 'Saved changes are retained. Unsubmitted forms will be closed.'],
  checklistHelp: ['Cochez chaque étape après l’avoir réalisée. Votre progression est enregistrée.', 'Check each step after completing it. Your progress is saved.'],
  backendLocal: ['Comptes et messagerie gérés localement ; aucun annuaire externe connecté.', 'Accounts and mailbox workflow are local; no external directory is connected.'],
  emptyScope: ['Aucun dossier dans votre périmètre pour le moment.', 'There are no cases in your scope yet.'],
  trackTitle: ['Suivi de la demande', 'Request tracking'],
  trackSent: ['Envoyée', 'Sent'], trackProgress: ['En cours', 'In progress'], trackPaused: ['En pause', 'Paused'], trackValidated: ['Validée', 'Validated'], trackRejected: ['Refusée', 'Rejected'],
  trackSentHint: ['La demande est enregistrée.', 'The request is recorded.'], trackProgressHint: ['L’IT examine la demande.', 'IT is reviewing the request.'],
  trackApprovedHint: ['Acceptée : le compte reste à activer.', 'Accepted: the account still has to be activated.'],
  trackPausedHint: ['Reprise dès que le matériel est confirmé.', 'Resumes once equipment is confirmed.'], trackValidatedHint: ['Le compte est actif.', 'The account is active.'],
  trackNotConcerned: ['Non concernée', 'Not applicable'], trackNow: ['Étape actuelle', 'Current stage'], trackDone: ['Terminée', 'Done'], trackNext: ['À venir', 'Upcoming'],
  trackStatusLive: ['Statut de la demande :', 'Request status:'], synced: ['Synchronisé à', 'Synced at'], liveUpdate: ['Mise à jour automatique toutes les 5 secondes', 'Updates automatically every 5 seconds'],
  allSteps: ['Voir toutes les étapes du parcours', 'Show every step of the journey'],
  progressLabel: ['Progression des premiers pas', 'First-steps progress'], stepsDone: ['étapes terminées', 'steps completed'], guidedTitle: ['Prise en main guidée', 'Guided start'],
  closureCountdown: ['Fermeture définitive', 'Final closure'], inDays: ['dans', 'in'], dayUnit: ['jour(s)', 'day(s)'], dueToday: ['aujourd’hui', 'today'], overdue: ['échéance dépassée', 'overdue'],
  retentionChoice: ['Durée de conservation choisie', 'Chosen retention'], retentionStd: ['Standard', 'Standard'], retentionLong: ['Longue', 'Long'],
  deadline: ['Échéance', 'Deadline'], unreadCount: ['notification(s) non lue(s)', 'unread notification(s)'],
  dismiss: ['Masquer le message', 'Dismiss message'], details: ['Détail du dossier', 'Case details'],
  noManagers: ['Aucun manager actif disponible. Contactez votre administrateur.', 'No active manager is available. Contact your administrator.'],
  incomplete: ['À faire', 'To do'], countryHint: ['Le pays suggère une langue et un fuseau ; vous pouvez les modifier.', 'Country suggests a language and time zone; you can change them.'],
  ventilationAlt: ['Unité de traitement d’air dans un local technique', 'Air handling unit inside a technical plant room'],
  lifecycleOverview: ['Étapes gérées par Parcours', 'Stages managed by Parcours'],
  arrivalStage: ['Arrivée', 'Arrival'],
  accessStage: ['Accès', 'Access'],
  departureStage: ['Départ', 'Departure'],
};
interface Locale { language: 'fr' | 'en'; setLanguage: (language: 'fr' | 'en') => void; t: (key: string) => string; date: (value: string | null, zone?: string) => string; }
const Context = createContext<Locale>(null!);
export function LocaleProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<'fr' | 'en'>(() => { try { return localStorage.getItem('parcours-language') === 'en' ? 'en' : 'fr'; } catch { return 'fr'; } });
  useEffect(() => { document.documentElement.lang = language; try { localStorage.setItem('parcours-language', language); } catch {} }, [language]);
  const t = (key: string) => (extra[key] || words[key])?.[language === 'fr' ? 0 : 1] || key;
  const date = (value: string | null, zone = 'UTC') => value ? new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short', timeZone: zone }).format(new Date(value)) : t('notProvided');
  return <Context.Provider value={{ language, setLanguage, t, date }}>{children}</Context.Provider>;
}
export const useLocale = () => useContext(Context);
