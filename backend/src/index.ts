import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { serverConfig } from './config/env';
import { apiRateLimiter } from './middleware/rateLimiter';
import { errorHandler } from './middleware/errorHandler';
import { healthRouter } from './routes/healthRoutes';
import { marketRouter } from './routes/marketRoutes';

const app = express();

app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || serverConfig.allowedOrigins.includes(origin) || serverConfig.allowedOrigins.includes('*')) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origin ${origin} not allowed by CORS policy`));
    },
    credentials: false,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use('/api', apiRateLimiter);

app.get('/', (_req, res) => {
  res.json({
    service: 'India Market Intelligence & Trading Workstation Backend',
    version: '0.5.0',
    phase: 4,
    healthEndpoint: '/api/health',
  });
});

app.use('/api/health', healthRouter);
app.use('/api/market', marketRouter);
app.use(errorHandler);

app.listen(serverConfig.port, () => {
  console.log(`[IMW Backend] Listening on port ${serverConfig.port} (${serverConfig.nodeEnv})`);
});
