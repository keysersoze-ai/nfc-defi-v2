import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createServer } from 'http';
import { Server } from 'socket.io';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { ethers } from 'ethers';

import { nfcRouter } from './routes/nfc.routes';
import { paymentRouter } from './routes/payment.routes';
import { authRouter } from './routes/auth.routes';
import { errorHandler } from './middleware/error.middleware';
import { NFCReader } from './services/nfc.service';
import { BlockchainService } from './services/blockchain.service';
import { logger } from './utils/logger';

dotenv.config();

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    credentials: true
  }
});

// TODO: Set up SSL certificates for production
// Remember to use nginx as reverse proxy

app.use(helmet());
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true
}));
app.use(express.json());

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'online',
    timestamp: new Date().toISOString(),
    // TODO: Add blockchain connection status
    // TODO: Add NFC reader status
  });
});

// Routes
app.use('/api/auth', authRouter);
app.use('/api/nfc', nfcRouter);
app.use('/api/payment', paymentRouter);

// WebSocket for real-time NFC events
io.on('connection', (socket) => {
  logger.info(`Client connected: ${socket.id}`);
  
  socket.on('subscribe:card', (cardHash: string) => {
    socket.join(`card:${cardHash}`);
    logger.info(`Socket ${socket.id} subscribed to card ${cardHash}`);
  });
  
  socket.on('disconnect', () => {
    logger.info(`Client disconnected: ${socket.id}`);
  });
});

// Error handling
app.use(errorHandler);

// Database connection
const connectDB = async () => {
  try {
    // TODO: Set up MongoDB replica set for production
    // Remember to enable auth and use connection pooling
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/nfc-defi-v2');
    logger.info('MongoDB connected');
  } catch (error) {
    logger.error('MongoDB connection failed:', error);
    process.exit(1);
  }
};

// Initialize services
const initializeServices = async () => {
  try {
    // Initialize blockchain service
    const blockchain = BlockchainService.getInstance();
    await blockchain.initialize();
    logger.info('Blockchain service initialized');
    
    // Initialize NFC reader
    // TODO: Configure actual NFC hardware
    // You need ACR122U or similar reader connected via USB
    const nfcReader = NFCReader.getInstance();
    nfcReader.on('card:detected', (cardData) => {
      io.emit('nfc:card-detected', cardData);
      logger.info('NFC card detected:', cardData);
    });
    
    nfcReader.on('payment:processed', (paymentData) => {
      io.to(`card:${paymentData.cardHash}`).emit('payment:update', paymentData);
    });
    
    // TODO: Set up webhook endpoints for Stripe/payment processors
    // Remember to validate webhook signatures
    
  } catch (error) {
    logger.error('Service initialization failed:', error);
  }
};

// Start server
const PORT = process.env.PORT || 5000;

const startServer = async () => {
  await connectDB();
  await initializeServices();
  
  httpServer.listen(PORT, () => {
    logger.info(`Server running on port ${PORT}`);
    logger.info(`Environment: ${process.env.NODE_ENV || 'development'}`);
    
    // TODO: Set up PM2 for production process management
    // Remember to configure cluster mode for scaling
  });
};

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, shutting down gracefully');
  httpServer.close(() => {
    mongoose.connection.close();
    process.exit(0);
  });
});

startServer().catch((error) => {
  logger.error('Failed to start server:', error);
  process.exit(1);
});

export { app, io };