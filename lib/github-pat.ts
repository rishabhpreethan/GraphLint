import { Octokit } from '@octokit/rest'

export class GitHubPATClient {
  private octokit: Octokit

  constructor(token: string) {
    if (!token) throw new Error('GitHub token is required')
    this.octokit = new Octokit({ auth: token })
  }

  async getPullRequest(owner: string, repo: string, pullNumber: number) {
    const { data } = await this.octokit.rest.pulls.get({ owner, repo, pull_number: pullNumber })
    return data
  }

  async getPullRequestFiles(owner: string, repo: string, pullNumber: number) {
    const { data } = await this.octokit.rest.pulls.listFiles({ owner, repo, pull_number: pullNumber })
    return data
  }

  async getFileContent(owner: string, repo: string, path: string, ref: string) {
    const { data } = await this.octokit.rest.repos.getContent({ owner, repo, path, ref })
    if (Array.isArray(data)) return null
    if ('content' in data && data.content) {
      return Buffer.from(data.content, 'base64').toString('utf-8')
    }
    return null
  }

  async getRepo(owner: string, repo: string) {
    const { data } = await this.octokit.rest.repos.get({ owner, repo })
    return data
  }

  async getBranch(owner: string, repo: string, branch: string) {
    const { data } = await this.octokit.rest.repos.getBranch({ owner, repo, branch })
    return data
  }

  async getTreeRecursive(owner: string, repo: string, treeSha: string) {
    const { data } = await this.octokit.rest.git.getTree({ owner, repo, tree_sha: treeSha, recursive: 'true' as any })
    return data
  }

  async compareCommits(owner: string, repo: string, base: string, head: string) {
    const { data } = await this.octokit.rest.repos.compareCommits({ owner, repo, base, head })
    return data
  }

  async createReview(
    owner: string,
    repo: string,
    pullNumber: number,
    body: string,
    event: 'COMMENT' | 'APPROVE' | 'REQUEST_CHANGES' = 'COMMENT',
    comments: Array<{ path: string; line: number; body: string }> = []
  ) {
    const { data } = await this.octokit.rest.pulls.createReview({
      owner,
      repo,
      pull_number: pullNumber,
      body,
      event,
      comments,
    })
    return data
  }

  async createReviewComment(
    owner: string,
    repo: string,
    pullNumber: number,
    commitId: string,
    body: string,
    path: string,
    line: number
  ) {
    const { data } = await this.octokit.rest.pulls.createReviewComment({
      owner,
      repo,
      pull_number: pullNumber,
      commit_id: commitId,
      body,
      path,
      line,
    })
    return data
  }
}
