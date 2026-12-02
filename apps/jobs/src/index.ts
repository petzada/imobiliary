import { schedule } from './cron';
import { consume } from './router';

export default {
  queue: (batch, env) => consume(batch, env),
  scheduled: (controller, env) => schedule(controller, env),
} satisfies ExportedHandler<Env>;
