/** WhatsApp interactive replies. PBMP chooses the component and the stored question. */

export const CHOICE_PHRASES = {
  list_projects: 'list projects',
  bye_laws: 'what are the bye-laws',
  penalty: 'calculate the penalty',
  status_alpha: 'what is the status of project alpha',
  ticket_t1001: 'Show ticket T-1001',
  sales_core: 'show sales for product PBMP-CORE geography IN from 2026-01-01 to 2026-03-31',
  quorum: 'what is the quorum',
  dues_a101: 'show dues for unit A-101',
  rights: 'what are the member rights',
  obligations: 'what are the member obligations',
}

export function phraseForChoice(choice) {
  const id = String(choice || '').trim()
  return CHOICE_PHRASES[id] || ''
}

export function wantsMenu(text) {
  const value = String(text || '').trim().toLowerCase()
  return ['hello', 'hi', 'menu', 'help', 'start', 'options', 'namaste'].includes(value)
}

export function menuMessages() {
  return [
    {
      label: 'Menu buttons: List projects, Bye-laws, Penalty',
      interactive: {
        type: 'button',
        body: { text: 'Choose a stored PBMP question.' },
        action: {
          buttons: [
            { type: 'reply', reply: { id: 'list_projects', title: 'List projects' } },
            { type: 'reply', reply: { id: 'bye_laws', title: 'Bye-laws' } },
            { type: 'reply', reply: { id: 'penalty', title: 'Penalty' } },
          ],
        },
      },
    },
    {
      label: 'Menu list: project status, ticket T-1001, sales, quorum, dues, rights, obligations',
      interactive: {
        type: 'list',
        body: { text: 'More stored questions.' },
        action: {
          button: 'View options',
          sections: [
            {
              title: 'PBMP',
              rows: [
                { id: 'status_alpha', title: 'Project status', description: 'Status of project alpha' },
                { id: 'ticket_t1001', title: 'Ticket T-1001', description: 'Lift lobby light' },
                { id: 'sales_core', title: 'Sales actuals', description: 'PBMP-CORE, India, Q1' },
                { id: 'quorum', title: 'Quorum', description: 'Stored governance rule' },
                { id: 'dues_a101', title: 'Dues A-101', description: 'Stored demo dues' },
                { id: 'rights', title: 'Member rights', description: 'Stored bye-law rights' },
                { id: 'obligations', title: 'Obligations', description: 'Stored bye-law duties' },
              ],
            },
          ],
        },
      },
    },
    {
      label: 'Open PBMP: https://pbmp.grow24.ai',
      interactive: {
        type: 'cta_url',
        body: { text: 'Open the PBMP workbench.' },
        action: {
          name: 'cta_url',
          parameters: {
            display_text: 'Open PBMP',
            url: 'https://pbmp.grow24.ai',
          },
        },
      },
    },
  ]
}
