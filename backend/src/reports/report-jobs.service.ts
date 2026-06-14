import { ForbiddenException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'crypto';

export type JobStatus = 'pending' | 'running' | 'completed' | 'failed';

interface BaseJobState {
  jobId: string;
  ownerId: string;
  kind: 'group' | 'student';
  createdAt: Date;
  updatedAt: Date;
}

export type JobState =
  | (BaseJobState & { status: 'pending' | 'running' })
  | (BaseJobState & { status: 'completed'; result: unknown })
  | (BaseJobState & { status: 'failed'; error: string });

const JOB_TTL_MS = 30 * 60_000;
const SWEEP_INTERVAL_MS = 5 * 60_000;

@Injectable()
export class ReportJobsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReportJobsService.name);
  private readonly jobs = new Map<string, JobState>();
  private sweeper?: NodeJS.Timeout;

  onModuleInit() {
    this.sweeper = setInterval(() => this.sweep(), SWEEP_INTERVAL_MS);
    this.sweeper.unref?.();
  }

  onModuleDestroy() {
    if (this.sweeper) clearInterval(this.sweeper);
  }

  enqueue<T>(
    ownerId: string,
    kind: 'group' | 'student',
    work: () => Promise<T>,
  ): string {
    const jobId = randomUUID();
    const now = new Date();
    this.jobs.set(jobId, {
      jobId,
      ownerId,
      kind,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });

    setImmediate(async () => {
      this.update(jobId, { status: 'running' });
      try {
        const result = await work();
        this.update(jobId, { status: 'completed', result });
      } catch (err) {
        const message = (err as Error).message ?? 'unknown error';
        this.logger.error(`Report job ${jobId} failed: ${message}`);
        this.update(jobId, { status: 'failed', error: message });
      }
    });

    return jobId;
  }

  get(ownerId: string, jobId: string): JobState {
    const job = this.jobs.get(jobId);
    if (!job) throw new NotFoundException('Job not found');
    if (job.ownerId !== ownerId) throw new ForbiddenException('Not your job');
    return job;
  }

  private update(jobId: string, patch: Partial<JobState>) {
    const job = this.jobs.get(jobId);
    if (!job) return;
    this.jobs.set(jobId, {
      ...job,
      ...patch,
      updatedAt: new Date(),
    } as JobState);
  }

  private sweep() {
    const cutoff = Date.now() - JOB_TTL_MS;
    for (const [id, state] of this.jobs) {
      if (state.updatedAt.getTime() < cutoff) this.jobs.delete(id);
    }
  }
}
