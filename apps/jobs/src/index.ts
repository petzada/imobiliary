import { schedule } from './cron';
import { errorTracker } from './observability';
import { consume } from './router';

export default {
  queue: (batch, env) => consume(batch, env),
  scheduled: async (controller, env) => {
    try {
      await schedule(controller, env);
    } catch (error) {
      await errorTracker(env).captureException(error, { runtime: 'jobs', cron: controller.cron });
      throw error;
    }
  },
} satisfies ExportedHandler<Env>;
