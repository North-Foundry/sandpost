import type { LogReport } from '../../api/logs'

const NEW_ISSUE = 'https://github.com/North-Foundry/sandpost/issues/new'

/**
 * Title and text of a new issue. They hold only the version and the system: the report is attached by
 * hand, after looking at it.
 */
export interface Issue {
  title: string,
  body: string
}

/**
 * Begin an issue about this installation, in English like the repository.
 */
export function problemIssue({ version, system }: Pick<LogReport, 'version' | 'system'>): Issue {
  return {
    title: 'Problem: ',
    body: `**What happened**\n\n\n**What I expected**\n\n\n**Report**\nDrag sandpost-report.zip here.\n\nSandpost ${version} on ${system}\n`
  }
}

/**
 * Address of GitHub's form with an issue already written.
 */
export function issueAddress({ title, body }: Issue): string {
  return `${NEW_ISSUE}?${new URLSearchParams({ title, body }).toString()}`
}
