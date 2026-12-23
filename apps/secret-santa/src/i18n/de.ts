/**
 * German translations
 */
export default {
  // Navigation
  nav: {
    home: 'Startseite',
    participants: 'Teilnehmer',
    groups: 'Gruppen',
    assignments: 'Zuweisungen',
    history: 'Verlauf',
    config: 'Einstellungen',
    howTo: 'Anleitung',
    getStarted: 'Los geht\'s',
    continue: 'Fortfahren',
    resetSession: 'Aktuelle Sitzung zurücksetzen',
  },

  navigation: {
    language: 'Sprache',
    toggleMenu: 'Menü umschalten',
  },

  // Home page
  home: {
    title: 'Wichteln',
    subtitle: 'Organisieren Sie Ihren Wichtel-Geschenkaustausch mit Leichtigkeit',
    welcome: 'Willkommen beim Wichteln!',
    description: 'Erstellen Sie einen lustigen und fairen Wichtel-Geschenkaustausch für Freunde, Familie oder Kollegen.',
    whatIs: {
      title: 'Was ist Wichteln?',
      description1: 'Wichteln ist eine lustige Weihnachtstradition, bei der jeder Person in einer Gruppe zufällig eine andere Person zugewiesen wird, der sie ein Geschenk machen soll. Die Identität des Schenkenden bleibt geheim, bis die Geschenke ausgetauscht werden.',
      description2: 'Diese App hilft Ihnen, Ihren Wichtel-Austausch zu organisieren, indem sie Teilnehmer zufällig zuweist und dabei alle von Ihnen festgelegten Einschränkungen respektiert (z.B. verhindert, dass Familienmitglieder sich gegenseitig ziehen).',
    },
    features: {
      title: 'Funktionen',
      manage: {
        title: 'Teilnehmer verwalten',
        description: 'Fügen Sie Personen einfach hinzu oder entfernen Sie sie von Ihrem Wichteln',
      },
      createGroups: {
        title: 'Gruppen erstellen',
        description: 'Legen Sie Ausschlussregeln fest, damit Paare oder Familienmitglieder sich nicht gegenseitig ziehen',
      },
      smartAssignment: {
        title: 'Intelligente Zuweisung',
        description: 'Generieren Sie zufällige Zuweisungen, die Ihre Gruppenbeschränkungen respektieren',
      },
      secureReveal: {
        title: 'Sichere Enthüllung',
        description: 'Namensüberprüfung stellt sicher, dass nur die richtige Person ihre Zuweisung sieht',
      },
      privacy: {
        title: 'Privatsphäre zuerst',
        description: 'Namensüberprüfung erforderlich, um Zuweisungen anzuzeigen',
      },
      groups: {
        title: 'Gruppenbeschränkungen',
        description: 'Verhindern Sie, dass Familienmitglieder oder Mitbewohner sich gegenseitig ziehen',
      },
      timing: {
        title: 'Zeitgesteuerte Anzeige',
        description: 'Zuweisungen werden 5 Sekunden lang angezeigt, um versehentliches Aufdecken zu verhindern',
      },
      history: {
        title: 'Verlaufsverfolgung',
        description: 'Speichern und überprüfen Sie Ihre letzten 5 generierten Listen',
      },
    },
    restore: {
      title: 'Personen und Gruppen sind gespeichert',
      description: 'Machen Sie weiter oder starten Sie eine neue Auslosung mit denselben Personen und Gruppen.',
      restoreButton: 'Weiter',
      startFreshButton: 'Neue Auslosung starten',
    },
    getStartedButton: 'Los geht\'s',
    orCheckOut: 'oder schauen Sie sich die',
    howToGuideLink: 'Anleitung',
  },

  // Errors when drawing or saving
  errors: {
    noValidDraw: 'Mit diesen Gruppen ist keine Auslosung möglich. Entfernen Sie jemanden aus einer Gruppe und versuchen Sie es erneut.',
    saveFailed: 'Speichern fehlgeschlagen. Möglicherweise ist der Browserspeicher voll.',
  },

  // Draw name and version
  draw: {
    nameLabel: 'Name der Auslosung',
    namePlaceholder: 'Büro-Weihnachten 2026',
    nameRequired: 'Geben Sie der Auslosung zuerst einen Namen (2 bis 60 Zeichen).',
    version: 'Version {version}',
  },

  // Participants page
  participants: {
    title: 'Teilnehmer',
    manageTitle: 'Teilnehmer verwalten',
    addPlaceholder: 'Teilnehmername eingeben...',
    addButton: 'Teilnehmer hinzufügen',
    adding: 'Wird hinzugefügt...',
    noParticipants: 'Noch keine Teilnehmer',
    addFirst: 'Fügen Sie oben Teilnehmer hinzu, um zu beginnen',
    count: '{count} Teilnehmer',
    countSingular: 'Teilnehmer',
    countPlural: 'Teilnehmer',
    remove: 'Entfernen',
    clearAll: 'Alle löschen',
    groups: 'Gruppen',
    groupsLabel: 'Gruppen:',
    deleteConfirm: 'Löschen?',
    removeTitle: 'Teilnehmer entfernen',
    confirmTitle: 'Klicken Sie erneut zur Bestätigung',
    clearAllPrompt: 'Möchten Sie wirklich alle {count} Teilnehmer entfernen? Dies wird auch alle Gruppen löschen.',
    breadcrumb: {
      step1: '1. Teilnehmer',
      step2: '2. Gruppen (optional)',
      step3: '3. Zuweisungen generieren',
      current: 'Teilnehmer',
      groups: 'Gruppen (optional)',
      assignments: 'Zuweisungen generieren',
    },
    nextButton: 'Weiter: Gruppen (optional)',
  },

  // Groups page
  groups: {
    title: 'Gruppen',
    createTitle: 'Gruppen erstellen (optional)',
    description: 'Gruppieren Sie Teilnehmer, die sich nicht gegenseitig ziehen sollten (z.B. Paare, Familienmitglieder)',
    createButton: 'Gruppe erstellen',
    createNewButton: '+ Neue Gruppe erstellen',
    createButtonShort: 'Erstellen',
    enterGroupName: 'Gruppenname eingeben...',
    noGroups: 'Noch keine Gruppen erstellt',
    createFirst: 'Gruppen sind optional. Erstellen Sie Gruppen, um zu verhindern, dass bestimmte Personen sich gegenseitig ziehen.',
    groupName: 'Gruppenname',
    addParticipant: '+ Teilnehmer zur Gruppe hinzufügen',
    removeGroup: 'Gruppe entfernen',
    deleteButton: 'Löschen',
    removePrompt: 'Gruppe "{name}" entfernen? Teilnehmer werden nicht gelöscht.',
    unassigned: 'Nicht zugewiesene Teilnehmer',
    inGroup: 'in {count} Gruppe(n)',
    members: 'Mitglieder',
    minParticipants: 'Fügen Sie mindestens 2 Teilnehmer hinzu, um Gruppen zu erstellen',
    breadcrumb: {
      step1Done: '1. Teilnehmer ✓',
      step2: '2. Gruppen (optional)',
      step2Done: '2. Gruppen ✓',
      step3: '3. Zuweisungen generieren',
      participants: 'Teilnehmer',
      current: 'Gruppen (optional)',
      assignments: 'Zuweisungen generieren',
    },
    nextButton: 'Weiter: Zuweisungen generieren',
  },

  // Assignments page
  assignments: {
    title: 'Zuweisungen generieren',
    generate: 'Zuweisungen generieren',
    regenerate: 'Zuweisungen neu generieren',
    generating: 'Wird generiert...',
    clearCurrent: 'Aktuelle löschen',
    clearPrompt: 'Möchten Sie die aktuellen Zuweisungen wirklich löschen? Dies wird sie nicht aus dem Verlauf löschen.',
    regeneratePrompt: 'Das erneute Generieren löscht die aktuellen Zuweisungen, einschließlich derjenigen, die bereits aufgedeckt wurden. Fortfahren?',
    minParticipants: 'Fügen Sie mindestens 2 Teilnehmer hinzu, um Zuweisungen zu generieren',
    oneMore: 'Fügen Sie noch 1 Teilnehmer hinzu, um Zuweisungen zu generieren',
    summary: '{count} Teilnehmer',
    summaryWithGroups: '{count} Teilnehmer, {groups} Gruppen mit Ausschlüssen',
    groupsWithExclusions: 'Gruppen mit Ausschlüssen',
    revealed: 'aufgedeckt',
    secretSantaAssignments: 'Wichtel-Zuweisungen',
    clickToReveal: 'Klicken Sie auf einen Namen, um Ihre Wichtel-Zuweisung zu überprüfen und aufzudecken',
    revealedAt: 'Aufgedeckt',
    breadcrumb: {
      step1Done: '1. Teilnehmer ✓',
      step2Done: '2. Gruppen ✓',
      step3: '3. Zuweisungen generieren',
      participants: 'Teilnehmer',
      groups: 'Gruppen (optional)',
      current: 'Zuweisungen generieren',
    },
  },

  // Assignment viewer
  viewer: {
    title: 'Ihre Zuweisungen',
    verifyIdentity: '🎅 Identität überprüfen',
    clickToReveal: 'Klicken Sie auf Ihren Namen, um Ihre Wichtel-Zuweisung aufzudecken',
    verify: 'Überprüfen und aufdecken',
    enterName: 'Geben Sie Ihren Namen ein, um diese Zuweisung aus der Historie anzuzeigen',
    namePlaceholder: 'Geben Sie Ihren Namen ein...',
    yourName: 'Ihr Name',
    nameRequired: 'Bitte geben Sie Ihren Namen ein',
    nameError: 'Name stimmt nicht überein. Bitte versuchen Sie es erneut.',
    revealing: 'Zuweisung wird aufgedeckt...',
    revealAssignment: 'Zuweisung aufdecken',
    youAreSecretSantaFor: 'Sie waren Wichtel für:',
    closeIn: 'Schließt in {seconds} Sekunden',
    closeNow: 'Jetzt schließen',
    gives: '{giver} schenkt {receiver}',
    givesTo: 'schenkt',
    revealed: 'Aufgedeckt {date}',
  },

  // History
  history: {
    title: 'Zuweisungsverlauf',
    noHistory: 'Noch kein Verlauf',
    description: 'Generieren Sie Zuweisungen, um den Verlauf aufzubauen',
    lastGenerated: 'Letzte',
    generatedLists: 'generierte Listen',
    viewDetails: 'Details anzeigen',
    loadList: 'Liste laden',
    clearAll: 'Gesamten Verlauf löschen',
    clearPrompt: 'Möchten Sie wirklich alle {count} gespeicherten Listen löschen? Dies kann nicht rückgängig gemacht werden.',
    backToHistory: 'Zurück zum Verlauf',
    current: 'Aktuell',
    participants: 'Teilnehmer',
    revealed: 'aufgedeckt',
    groups: 'Gruppen',
    remake: 'Mit denselben Einstellungen wiederholen',
    remakePrompt: 'Dies startet eine neue Sitzung mit denselben Teilnehmern und Gruppen aus dieser historischen Liste. Fortfahren?',
    verificationDisabled: 'Das Anzeigen von Zuweisungen im Verlauf ist deaktiviert. Aktivieren Sie es in den Einstellungen, um diese Funktion zu nutzen.',
    revealedAt: 'Aufgedeckt',
  },

  // Config page
  config: {
    title: 'Einstellungen',
    historySettings: 'Verlaufseinstellungen',
    privacySettings: 'Datenschutzeinstellungen',
    sessionManagement: 'Sitzungsverwaltung',
    dangerZone: 'Gefahrenzone',
    maxHistory: {
      label: 'Maximale Verlaufsanzahl',
      description: 'Anzahl der Zuweisungslisten, die im Verlauf gespeichert werden sollen (1-50). Ältere Einträge werden automatisch entfernt.',
      currently: 'Aktuell:',
      inStorage: 'Im Speicher:',
      error: 'Maximale Verlaufsanzahl muss zwischen 1 und 50 liegen',
      trimmed: 'Älteste Auslosungen aus dem Verlauf entfernt: {count}',
    },
    allowHistoryView: {
      label: 'Anzeigen von Zuweisungen im Verlauf erlauben',
      description: 'Wenn aktiviert, können Sie Zuweisungen aus früheren Listen auf der Verlaufsseite aufdecken (gleiche Überprüfung wie bei aktuellen Zuweisungen).',
    },
    resetSession: {
      label: 'Aktuelle Sitzung zurücksetzen',
      description: 'Setzen Sie die aktuelle Sitzung zurück, um mit neuen Teilnehmern und Gruppen neu zu beginnen. Ihre abgeschlossenen Zuweisungslisten bleiben im Verlauf erhalten.',
      button: 'Aktuelle Sitzung zurücksetzen',
      prompt: 'Möchten Sie die aktuelle Sitzung wirklich zurücksetzen? Dies löscht alle Teilnehmer, Gruppen und die aktuelle Zuweisungsliste. Die aktuelle Liste wird im Verlauf gespeichert, wenn sie Zuweisungen hat.',
      success: 'Die aktuelle Sitzung wurde zurückgesetzt. Sie können mit neuen Teilnehmern und Gruppen von vorne beginnen.',
    },
    resetDefaults: {
      description: 'Alle Konfigurationseinstellungen auf ihre Standardwerte zurücksetzen.',
      button: 'Alle Einstellungen auf Standard zurücksetzen',
      prompt: 'Möchten Sie wirklich alle Einstellungen auf die Standardwerte zurücksetzen?',
    },
    save: 'Änderungen speichern',
    unsavedChanges: 'Sie haben nicht gespeicherte Änderungen',
  },

  // How To page
  howTo: {
    title: 'Anleitung',
    step1: {
      title: 'Auslosung benennen und Teilnehmer hinzufügen',
      description: 'Öffnen Sie die Seite <strong>Teilnehmer</strong>, geben Sie der Auslosung einen Namen und fügen Sie alle hinzu, die mitmachen.',
      detail1: 'Geben Sie jeden Namen ein und klicken Sie auf "Teilnehmer hinzufügen"',
      detail2: 'Sie brauchen mindestens 2 Teilnehmer für eine Auslosung',
      detail3: 'Mit × neben dem Namen entfernen Sie einen Teilnehmer',
    },
    step2: {
      title: 'Gruppen erstellen (optional)',
      description: 'Wenn Paare oder Familienmitglieder einander nicht ziehen sollen, erstellen Sie Gruppen auf der Seite <strong>Gruppen</strong>.',
      detail1: 'Klicken Sie auf "Neue Gruppe erstellen" und geben Sie ihr einen Namen (z. B. "Familie Schmidt")',
      detail2: 'Fügen Sie Teilnehmer über die Auswahlliste hinzu',
      detail3: 'Personen in derselben Gruppe werden einander nie zugewiesen',
    },
    step3: {
      title: 'Zuweisungen generieren',
      description: 'Öffnen Sie die Seite <strong>Zuweisungen</strong> und klicken Sie auf "Zuweisungen generieren".',
      detail1: 'Jede Person beschenkt genau eine andere und wird genau einmal beschenkt',
      detail2: 'Gruppen werden automatisch berücksichtigt',
      detail3: 'Jede neue Auslosung unter demselben Namen erhält eine neue Versionsnummer',
    },
    step4: {
      title: 'Zuweisungen aufdecken',
      description: 'Alle Teilnehmer können auf ihren Namen klicken und sehen, wen sie beschenken.',
      detail1: 'Klicken Sie auf den Namen eines Teilnehmers',
      detail2: 'Geben Sie den Namen zur Bestätigung ein, ohne Zeitlimit',
      detail3: 'Danach wird die Zuweisung 5 Sekunden lang angezeigt',
      detail4: 'Anschließend ist die Zuweisung als "aufgedeckt" markiert',
    },
    step5: {
      title: 'Verlauf ansehen',
      description: 'Auf der Seite <strong>Verlauf</strong> finden Sie Ihre bisherigen Auslosungen.',
      detail1: 'Die letzten Auslosungen werden gespeichert (Standard: 5, in den Einstellungen änderbar)',
      detail2: 'Klicken Sie auf "Details anzeigen", um eine Auslosung zu öffnen',
      detail3: 'Mit "Mit denselben Einstellungen wiederholen" übernehmen Sie Personen und Gruppen',
      detail4: 'Wenn in den Einstellungen erlaubt, können Sie auch hier Zuweisungen nach Eingabe des Namens aufdecken',
    },
    step6: {
      title: 'Einstellungen anpassen',
      description: 'Auf der Seite <strong>Einstellungen</strong> passen Sie die App an.',
      detail1: '<strong>Maximale Verlaufsanzahl:</strong> Wie viele Auslosungen gespeichert bleiben (1-50, Standard: 5)',
      detail2: '<strong>Anzeigen von Zuweisungen im Verlauf erlauben:</strong> Ob frühere Zuweisungen nach Eingabe des Namens sichtbar sind',
      detail3: '<strong>Aktuelle Sitzung zurücksetzen:</strong> Löscht Teilnehmer, Gruppen und die aktuelle Auslosung, der Verlauf bleibt',
      detail4: '<strong>Alle Einstellungen auf Standard zurücksetzen:</strong> Stellt die ursprünglichen Einstellungen wieder her',
    },
    tips: {
      title: 'Tipps',
      tip1: 'Vereinbaren Sie das Budget, bevor die Zuweisungen aufgedeckt werden',
      tip2: 'Zu viele oder zu große Gruppen können eine Auslosung unmöglich machen',
      tip3: 'Ihre Daten sind nur in diesem Browser gespeichert, Sie können später weitermachen',
      tip4: 'Personen und Gruppen bleiben gespeichert, auch wenn Sie eine neue Auslosung starten',
      tip5: 'Ändern Sie die Verlaufsanzahl in den Einstellungen, um mehr oder weniger Auslosungen zu behalten',
      tip6: 'Erlauben Sie das Anzeigen im Verlauf, wenn Sie frühere Zuweisungen noch einmal sehen möchten',
    },
    startButton: 'Auslosung starten',
  },

  // Common
  common: {
    cancel: 'Abbrechen',
    confirm: 'Bestätigen',
    save: 'Speichern',
    delete: 'Löschen',
    edit: 'Bearbeiten',
    close: 'Schließen',
    back: 'Zurück',
    next: 'Weiter',
    loading: 'Wird geladen...',
    error: 'Fehler',
    success: 'Erfolg',
    footer: 'Mit ❤️ gemacht, um Urlaubsfreude zu verbreiten',
  },
};
