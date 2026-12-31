import { createApp } from './bootstrap';
createApp()
  .then(({ app }) => app.listen(Number(process.env.PORT || 3000), '0.0.0.0'))
  .catch((error) => {
    console.error('startup_failed', error);
    process.exit(1);
  });
