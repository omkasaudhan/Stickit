export const BOARD_TEMPLATES = {
  default: {
    key: 'default',
    name: 'Standard Kanban',
    description: 'Classic four-stage workflow for general team projects.',
    color: '#4f46e5',
    columns: ['To Do', 'In Progress', 'Review', 'Done'],
    labelPalette: [],
    sampleTasks: [],
  },
  sprint: {
    key: 'sprint',
    name: 'Agile Sprint Board',
    description: 'Engineering sprint workflow with backlog, review, and QA stages.',
    color: '#0891b2',
    columns: ['Backlog', 'Sprint Ready', 'In Progress', 'Code Review', 'QA', 'Done'],
    labelPalette: [
      { name: 'backend', color: '#4f46e5' },
      { name: 'frontend', color: '#0891b2' },
      { name: 'qa', color: '#d97706' },
      { name: 'release', color: '#059669' },
    ],
    sampleTasks: [
      {
        columnTitle: 'Backlog',
        title: 'Define sprint scope and story points',
        description: 'Review prioritized backlog items with product and engineering.',
        priority: 'medium',
        labels: ['release'],
        subtasks: [
          { title: 'Confirm acceptance criteria', completed: true },
          { title: 'Estimate engineering effort', completed: false },
        ],
      },
      {
        columnTitle: 'Sprint Ready',
        title: 'Implement API rate limiting & metrics',
        description: 'Ensure health endpoints and auth limits are instrumented.',
        priority: 'high',
        labels: ['backend'],
      },
      {
        columnTitle: 'In Progress',
        title: 'Ship sprint release milestone',
        description: 'Coordinate final QA sign-off and production deployment.',
        priority: 'urgent',
        labels: ['release', 'qa'],
        isMilestone: true,
      },
    ],
  },
  bug_tracker: {
    key: 'bug_tracker',
    name: 'Bug & Issue Tracker',
    description: 'Triage, fix, verify, and resolve incoming product defects.',
    color: '#dc2626',
    columns: ['Reported', 'Triage', 'Fixing', 'Verifying', 'Resolved'],
    labelPalette: [
      { name: 'bug', color: '#dc2626' },
      { name: 'regression', color: '#d97706' },
      { name: 'ui', color: '#7c3aed' },
    ],
    sampleTasks: [
      {
        columnTitle: 'Reported',
        title: 'Reproduce mobile sidebar scroll issue',
        description: 'Collect browser version and viewport dimensions from reporter.',
        priority: 'high',
        labels: ['bug', 'ui'],
      },
      {
        columnTitle: 'Triage',
        title: 'Verify webhook retry backoff timing',
        description: 'Check logs for duplicate delivery attempts during transient timeouts.',
        priority: 'medium',
        labels: ['regression'],
      },
    ],
  },
  content: {
    key: 'content',
    name: 'Content Calendar',
    description: 'Plan, draft, edit, and publish articles or launch campaigns.',
    color: '#059669',
    columns: ['Ideas', 'Drafting', 'Editing', 'Scheduled', 'Published'],
    labelPalette: [
      { name: 'blog', color: '#059669' },
      { name: 'social', color: '#db2777' },
      { name: 'video', color: '#7c3aed' },
    ],
    sampleTasks: [
      {
        columnTitle: 'Ideas',
        title: 'Customer case study: remote async teams',
        description: 'Outline interview questions and key productivity metrics.',
        priority: 'medium',
        labels: ['blog'],
      },
      {
        columnTitle: 'Drafting',
        title: 'Product launch announcement thread',
        description: 'Prepare visuals, release notes link, and launch checklist.',
        priority: 'high',
        labels: ['social'],
        subtasks: [
          { title: 'Write hook & feature bullets', completed: true },
          { title: 'Attach product screenshots', completed: false },
        ],
      },
    ],
  },
};

export function getTemplateByKey(key = 'default') {
  return BOARD_TEMPLATES[key] || BOARD_TEMPLATES.default;
}

export function listPublicTemplates() {
  return Object.values(BOARD_TEMPLATES).map(
    ({ key, name, description, color, columns }) => ({
      key,
      name,
      description,
      color,
      columns,
    })
  );
}
