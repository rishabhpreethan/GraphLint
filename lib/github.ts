import { Octokit } from '@octokit/rest'
import { createAppAuth } from '@octokit/auth-app'

export interface GitHubConfig {
  appId: string
  privateKey: string
  installationId: number
}

export class GitHubClient {
  private octokit: Octokit

  constructor(config: GitHubConfig) {
    this.octokit = new Octokit({
      authStrategy: createAppAuth,
      auth: {
        appId: config.appId,
        privateKey: config.privateKey,
        installationId: config.installationId,
      },
    })
  }

  async getPullRequest(owner: string, repo: string, pullNumber: number) {
    const { data } = await this.octokit.rest.pulls.get({
      owner,
      repo,
      pull_number: pullNumber,
    })
    return data
  }

  async getPullRequestFiles(owner: string, repo: string, pullNumber: number) {
    const { data } = await this.octokit.rest.pulls.listFiles({
      owner,
      repo,
      pull_number: pullNumber,
    })
    return data
  }

  async getFileContent(owner: string, repo: string, path: string, ref: string) {
    try {
      const { data } = await this.octokit.rest.repos.getContent({
        owner,
        repo,
        path,
        ref,
      })
      
      if ('content' in data) {
        return Buffer.from(data.content, 'base64').toString('utf-8')
      }
      return null
    } catch (error) {
      console.error(`Failed to get file content for ${path}:`, error)
      return null
    }
  }

  async createReview(
    owner: string,
    repo: string,
    pullNumber: number,
    body: string,
    event: 'COMMENT' | 'APPROVE' | 'REQUEST_CHANGES' = 'COMMENT',
    comments: Array<{
      path: string
      line: number
      body: string
    }> = []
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

  async getInstallationRepositories(installationId: number) {
    const { data } = await this.octokit.rest.apps.listReposAccessibleToInstallation({
      installation_id: installationId,
    })
    return data.repositories
  }
}
