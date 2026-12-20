import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { serverConfig } from './config/env';
import { apiRateLimiter } from './middleware/rateLimiter';
import { errorHandler } from './middleware/errorHandler';
import { brokerRouter } from './routes/brokerRoutes';
import { healthRouter } from './routes/healthRoutes';
import { marketRouter } from './routes/marketRoutes';
import { newsRouter } from './routes/newsRoutes';
import { notifyRouter } from './routes/notifyRoutes';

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
    version: '2.0.2',
    phase: 17,
    healthEndpoint: '/api/health',
    brokerEndpoint: '/api/broker/status',
    newsEndpoint: '/api/news',
    notifyEndpoint: '/api/notify/status',
  });
});

app.use('/api/health', healthRouter);
app.use('/api/market', marketRouter);
app.use('/api/broker', brokerRouter);
app.use('/api/news', newsRouter);
app.use('/api/notify', notifyRouter);
app.use(errorHandler);

app.listen(serverConfig.port, () => {
  console.log(`[IMW Backend] Listening on port ${serverConfig.port} (${serverConfig.nodeEnv})`);
});
