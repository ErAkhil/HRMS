import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';

// One bcrypt check keeps a core busy for a large part of a second. On the main thread, a morning rush of
// sign-ins would stop the server answering anyone else, so the work happens on threads of its own.
const MAX_THREADS = Math.max(1, Math.min(4, availableParallelism() - 1));

// Plain JavaScript in a string, because a worker can't load the TypeScript source that the tests run.
const THREAD = `
const { parentPort, workerData } = require('node:worker_threads');
const bcrypt = require(workerData);
parentPort.on('message', ({ id, method, args }) => {
  try { parentPort.postMessage({ id, value: bcrypt[method](...args) }); }
  catch (err) { parentPort.postMessage({ id, error: err.message }); }
});`;

type Reply = { id: number; value?: unknown; error?: string };
type Job = { resolve: (value: unknown) => void; reject: (err: Error) => void };
type Thread = { worker: Worker; jobs: Map<number, Job> };

const threads: Thread[] = [];
let nextId = 0;

function startThread(): Thread {
  const worker = new Worker(THREAD, { eval: true, workerData: require.resolve('bcryptjs') });
  const thread: Thread = { worker, jobs: new Map() };
  const drop = (err: Error) => {
    const at = threads.indexOf(thread);
    if (at >= 0) threads.splice(at, 1);
    for (const job of thread.jobs.values()) job.reject(err);
    thread.jobs.clear();
  };
  worker.on('message', ({ id, value, error }: Reply) => {
    const job = thread.jobs.get(id);
    thread.jobs.delete(id);
    // An idle thread must not keep the process from ending.
    if (thread.jobs.size === 0) worker.unref();
    if (error === undefined) job?.resolve(value);
    else job?.reject(new Error(error));
  });
  worker.on('error', drop);
  worker.on('exit', () => drop(new Error('The password thread stopped')));
  threads.push(thread);
  return thread;
}

function run<T>(method: 'hashSync' | 'compareSync', args: unknown[]): Promise<T> {
  let thread = threads.reduce<Thread | undefined>((best, t) => (!best || t.jobs.size < best.jobs.size ? t : best), undefined);
  if (!thread || (thread.jobs.size > 0 && threads.length < MAX_THREADS)) thread = startThread();
  const { worker, jobs } = thread;
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    jobs.set(id, { resolve: resolve, reject });
    worker.ref();
    worker.postMessage({ id, method, args });
  });
}

export const hash = (password: string, rounds: number) => run<string>('hashSync', [password, rounds]);
export const compare = (password: string, passwordHash: string) => run<boolean>('compareSync', [password, passwordHash]);
