import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import {apiThrottle} from './middleware/throttle';
import {requestSecurity} from './middleware/request-security';
import { createServer } from 'http';
import { config } from './config';
import { errorHandler } from './middleware/error-handler';
import { logger } from './utils/logger';
import { connectDB, prisma } from './config/database';
import { connectRedis, getRedis } from './config/redis';
import routes from './routes';

const app = express();
app.set('query parser', 'simple');
app.set('trust proxy',config.trustProxy);
app.disable('x-powered-by');

app.use(helmet());
app.use('/api',(_req,res,next)=>{res.setHeader('Cache-Control','no-store');next();});
app.use(cors({ origin: config.frontendUrl, credentials: true }));
// Apply cheap protocol/origin checks and throttling before reading any body.
app.use('/api',requestSecurity,apiThrottle,express.json({limit:'128kb',inflate:false}));

app.use('/api/v1', routes);

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'OK', timestamp: new Date().toISOString(), uptime: process.uptime() });
});

app.get('/ready', async (_req,res) => {
  try { await Promise.all([prisma.$queryRaw`SELECT 1`,getRedis().ping()]); res.json({status:'ready'}); }
  catch { res.status(503).json({status:'unavailable'}); }
});

app.use((_req,res)=>res.status(404).json({success:false,message:'Route not found'}));
app.use(errorHandler);

const server = createServer({maxHeaderSize:16*1024,headersTimeout:10000,requestTimeout:30000,keepAliveTimeout:5000,connectionsCheckingInterval:1000},app);

const startServer = async () => {
  try {
    await connectDB();
    logger.info('✅ Database connected');
    await connectRedis();
    logger.info('✅ Redis connected');
    const PORT = config.port;
    server.listen(PORT, () => {
      logger.info(`🚀 Server running on port ${PORT}`);
    });
  } catch (error) {
    logger.error('Failed to start server', error);
    process.exit(1);
  }
};

if (require.main === module) {
  startServer();
  const shutdown=()=>server.close(async()=>{await Promise.allSettled([prisma.$disconnect(),getRedis().quit()]);process.exit(0);});
  process.on('SIGTERM',shutdown);
  process.on('SIGINT',shutdown);
}

export { app, server };
