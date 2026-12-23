/**
 * English translations
 */
export default {
  // Navigation
  nav: {
    home: 'Home',
    participants: 'Participants',
    groups: 'Groups',
    assignments: 'Assignments',
    history: 'History',
    config: 'Config',
    howTo: 'How To',
    getStarted: 'Get Started',
    continue: 'Continue',
    resetSession: 'Reset Current Session',
  },

  navigation: {
    language: 'Language',
    toggleMenu: 'Toggle menu',
  },

  // Home page
  home: {
    title: 'Secret Santa',
    subtitle: 'Organize your Secret Santa gift exchange with ease',
    welcome: 'Welcome to Secret Santa!',
    description: 'Create a fun and fair Secret Santa gift exchange for your friends, family, or colleagues.',
    whatIs: {
      title: 'What is Secret Santa?',
      description1: 'Secret Santa is a fun holiday tradition where each person in a group is randomly assigned another person to give a gift to. The identity of the gift giver remains secret until the gifts are exchanged.',
      description2: 'This app helps you organize your Secret Santa exchange by randomly assigning participants while respecting any constraints you set (like preventing family members from drawing each other).',
    },
    features: {
      title: 'Features',
      manage: {
        title: 'Manage Participants',
        description: 'Easily add and remove people joining your Secret Santa',
      },
      createGroups: {
        title: 'Create Groups',
        description: 'Set exclusion rules so couples or family members don\'t draw each other',
      },
      smartAssignment: {
        title: 'Smart Assignment',
        description: 'Generate random assignments that respect your group constraints',
      },
      secureReveal: {
        title: 'Secure Reveal',
        description: 'Name verification ensures only the right person sees their assignment',
      },
      privacy: {
        title: 'Privacy First',
        description: 'Name verification required to view assignments',
      },
      groups: {
        title: 'Group Constraints',
        description: 'Prevent family members or roommates from drawing each other',
      },
      timing: {
        title: 'Timed Viewing',
        description: 'Assignments display for 5 seconds to prevent accidental reveals',
      },
      history: {
        title: 'History Tracking',
        description: 'Save and review your last 5 generated lists',
      },
    },
    restore: {
      title: 'Your people and groups are saved',
      description: 'Continue where you left off, or start a new draw with the same people and groups.',
      restoreButton: 'Continue',
      startFreshButton: 'Start a new draw',
    },
    getStartedButton: 'Get Started',
    orCheckOut: 'or check out the',
    howToGuideLink: 'how-to guide',
  },

  // Errors when drawing or saving
  errors: {
    noValidDraw: 'No valid draw is possible with these groups. Remove someone from a group and try again.',
    saveFailed: 'Failed to save. Your browser storage might be full.',
  },

  // Draw name and version
  draw: {
    nameLabel: 'Name this draw',
    namePlaceholder: 'Office Christmas 2026',
    nameRequired: 'Name the draw first (2 to 60 characters).',
    version: 'Version {version}',
  },

  // Participants page
  participants: {
    title: 'Participants',
    manageTitle: 'Manage Participants',
    addPlaceholder: 'Enter participant name...',
    addButton: 'Add Participant',
    adding: 'Adding...',
    noParticipants: 'No participants yet',
    addFirst: 'Add participants above to get started',
    count: '{count} participant(s)',
    countSingular: 'participant',
    countPlural: 'participants',
    remove: 'Remove',
    clearAll: 'Clear All',
    groups: 'Groups',
    groupsLabel: 'Groups:',
    deleteConfirm: 'Delete?',
    removeTitle: 'Remove participant',
    confirmTitle: 'Click again to confirm',
    clearAllPrompt: 'Are you sure you want to remove all {count} participants? This will also clear all groups.',
    breadcrumb: {
      step1: '1. Participants',
      step2: '2. Groups (Optional)',
      step3: '3. Generate Assignments',
      current: 'Participants',
      groups: 'Groups (Optional)',
      assignments: 'Generate Assignments',
    },
    nextButton: 'Next: Groups (Optional)',
  },

  // Groups page
  groups: {
    title: 'Groups',
    createTitle: 'Create Groups (Optional)',
    description: 'Group participants who shouldn\'t draw each other (e.g., couples, family members)',
    createButton: 'Create Group',
    createNewButton: '+ Create New Group',
    createButtonShort: 'Create',
    enterGroupName: 'Enter group name...',
    noGroups: 'No groups created yet',
    createFirst: 'Groups are optional. Create groups to prevent certain people from drawing each other.',
    groupName: 'Group name',
    addParticipant: '+ Add participant to group',
    removeGroup: 'Remove group',
    deleteButton: 'Delete',
    removePrompt: 'Remove group "{name}"? Participants will not be deleted.',
    unassigned: 'Unassigned Participants',
    inGroup: 'in {count} group(s)',
    members: 'members',
    minParticipants: 'Add at least 2 participants to create groups',
    breadcrumb: {
      step1Done: '1. Participants ✓',
      step2: '2. Groups (Optional)',
      step2Done: '2. Groups ✓',
      step3: '3. Generate Assignments',
      participants: 'Participants',
      current: 'Groups (Optional)',
      assignments: 'Generate Assignments',
    },
    nextButton: 'Next: Generate Assignments',
  },

  // Assignments page
  assignments: {
    title: 'Generate Assignments',
    generate: 'Generate Assignments',
    regenerate: 'Regenerate Assignments',
    generating: 'Generating...',
    clearCurrent: 'Clear Current',
    clearPrompt: 'Are you sure you want to clear the current assignments? This will not delete them from history.',
    regeneratePrompt: 'Regenerating will clear the current assignments, including any that have been revealed. Continue?',
    minParticipants: 'Add at least 2 participants to generate assignments',
    oneMore: 'Add 1 more participant to generate assignments',
    summary: '{count} participants',
    summaryWithGroups: '{count} participants, {groups} groups with exclusions',
    groupsWithExclusions: 'groups with exclusions',
    revealed: 'revealed',
    secretSantaAssignments: 'Secret Santa Assignments',
    clickToReveal: 'Click on a name to verify and reveal your Secret Santa assignment',
    revealedAt: 'Revealed',
    breadcrumb: {
      step1Done: '1. Participants ✓',
      step2Done: '2. Groups ✓',
      step3: '3. Generate Assignments',
      participants: 'Participants',
      groups: 'Groups (Optional)',
      current: 'Generate Assignments',
    },
  },

  // Assignment viewer
  viewer: {
    title: 'Your Assignments',
    verifyIdentity: '🎅 Verify Your Identity',
    clickToReveal: 'Click on your name to reveal your Secret Santa assignment',
    verify: 'Verify and Reveal',
    enterName: 'Enter your name to view this assignment from history',
    namePlaceholder: 'Enter your name...',
    yourName: 'Your Name',
    nameRequired: 'Please enter your name',
    nameError: 'Name does not match. Please try again.',
    revealing: 'Revealing assignment...',
    revealAssignment: 'Reveal Assignment',
    youAreSecretSantaFor: 'you were Secret Santa for:',
    closeIn: 'This will close in {seconds} seconds',
    closeNow: 'Close Now',
    gives: '{giver} gives to {receiver}',
    givesTo: 'gives to',
    revealed: 'Revealed {date}',
  },

  // History
  history: {
    title: 'Assignment History',
    noHistory: 'No history yet',
    description: 'Generate assignments to start building history',
    lastGenerated: 'Last',
    generatedLists: 'generated lists',
    viewDetails: 'View Details',
    loadList: 'Load List',
    clearAll: 'Clear All History',
    clearPrompt: 'Are you sure you want to delete all {count} saved lists? This cannot be undone.',
    backToHistory: 'Back to History',
    current: 'Current',
    participants: 'participants',
    revealed: 'revealed',
    groups: 'groups',
    remake: 'Remake with Same Settings',
    remakePrompt: 'This will start a new session with the same participants and groups from this historical list. Continue?',
    verificationDisabled: 'Viewing assignments in history is disabled. Enable it in Config to use this feature.',
    revealedAt: 'Revealed',
  },

  // Config page
  config: {
    title: 'Configuration',
    historySettings: 'History Settings',
    privacySettings: 'Privacy Settings',
    sessionManagement: 'Session Management',
    dangerZone: 'Danger Zone',
    maxHistory: {
      label: 'Maximum History Count',
      description: 'Number of assignment lists to keep in history (1-50). Older entries will be automatically removed.',
      currently: 'Currently:',
      inStorage: 'In storage:',
      error: 'Max history count must be between 1 and 50',
      trimmed: 'Oldest draws removed from history: {count}',
    },
    allowHistoryView: {
      label: 'Allow Viewing Assignments in History',
      description: 'When enabled, you can reveal assignments from past lists in the history page (same verification as current assignments).',
    },
    resetSession: {
      label: 'Reset Current Session',
      description: 'Reset the current session to start fresh with new participants and groups. Your completed assignment lists will remain in history.',
      button: 'Reset Current Session',
      prompt: 'Are you sure you want to reset the current session? This will clear all participants, groups, and the current assignment list. The current list will be saved to history if it has assignments.',
      success: 'Current session has been reset. You can start fresh with new participants and groups.',
    },
    resetDefaults: {
      description: 'Reset all configuration settings to their default values.',
      button: 'Reset All Settings to Defaults',
      prompt: 'Are you sure you want to reset all settings to default values?',
    },
    save: 'Save Changes',
    unsavedChanges: 'You have unsaved changes',
  },

  // How To page
  howTo: {
    title: 'How To Use Secret Santa',
    step1: {
      title: 'Name the Draw and Add Participants',
      description: 'Open the <strong>Participants</strong> page, name your draw and add everyone who is taking part.',
      detail1: 'Enter each person\'s name and click "Add Participant"',
      detail2: 'You need at least 2 participants to generate assignments',
      detail3: 'You can remove participants by clicking the × button next to their name',
    },
    step2: {
      title: 'Create Groups (Optional)',
      description: 'If you have couples or family members who shouldn\'t draw each other, create exclusion groups on the <strong>Groups</strong> page.',
      detail1: 'Click "Create New Group" and give it a name (e.g., "Smith Family")',
      detail2: 'Add participants to the group using the dropdown',
      detail3: 'People in the same group will never be assigned to each other',
    },
    step3: {
      title: 'Generate Assignments',
      description: 'Go to the <strong>Assignments</strong> page and click "Generate Assignments" to create your Secret Santa pairings.',
      detail1: 'The system ensures everyone gives and receives exactly once',
      detail2: 'Group constraints are automatically respected',
      detail3: 'Each redraw under the same name gets a new version number',
    },
    step4: {
      title: 'Reveal Assignments',
      description: 'Each participant can click on their name to see who they\'re buying a gift for.',
      detail1: 'Click on a participant\'s name',
      detail2: 'Enter the name to confirm, with no time limit',
      detail3: 'The assignment is then displayed for 5 seconds',
      detail4: 'After viewing, the assignment is marked as "revealed"',
    },
    step5: {
      title: 'View History',
      description: 'Check the <strong>History</strong> page to see your past generated lists.',
      detail1: 'Recent assignment lists are saved (default: 5, configurable in Config)',
      detail2: 'Click "View Details" to see a specific list',
      detail3: 'Click "Remake with Same Settings" to reuse its people and groups',
      detail4: 'If enabled in Config, you can click on assignments to reveal them with name verification',
    },
    step6: {
      title: 'Configure Settings',
      description: 'Visit the <strong>Config</strong> page to customize your Secret Santa experience.',
      detail1: '<strong>Maximum History Count:</strong> Set how many past assignment lists to keep (1-50, default: 5)',
      detail2: '<strong>Allow Viewing Assignments in History:</strong> Enable/disable the ability to reveal past assignments with name verification',
      detail3: '<strong>Reset Current Session:</strong> Clear participants, groups, and current list while preserving history',
      detail4: '<strong>Reset All Settings:</strong> Restore all configuration to default values',
    },
    tips: {
      title: 'Tips',
      tip1: 'Make sure everyone knows their budget limit before revealing assignments',
      tip2: 'Use groups wisely - too many constraints can make it impossible to generate valid assignments',
      tip3: 'Your data is saved locally in your browser, so you can close and come back later',
      tip4: 'People and groups stay saved, even when you start a new draw',
      tip5: 'Adjust the history limit in Config if you need to keep more or fewer past lists',
      tip6: 'Enable "Allow Viewing Assignments in History" if you want to review past assignments securely',
    },
    startButton: 'Start Creating Your Secret Santa',
  },

  // Common
  common: {
    cancel: 'Cancel',
    confirm: 'Confirm',
    save: 'Save',
    delete: 'Delete',
    edit: 'Edit',
    close: 'Close',
    back: 'Back',
    next: 'Next',
    loading: 'Loading...',
    error: 'Error',
    success: 'Success',
    footer: 'Made with ❤️ for spreading holiday cheer',
  },
};
