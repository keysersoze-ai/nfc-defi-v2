'use client';

import { useState, useEffect } from 'react';
import { useAccount, useBalance } from 'wagmi';
import { ConnectButton } from '@rainbow-me/rainbowkit';
import { motion } from 'framer-motion';
import { toast } from 'react-hot-toast';
import io from 'socket.io-client';
import { formatEther } from 'viem';

export default function Home() {
  const { address, isConnected } = useAccount();
  const { data: balance } = useBalance({ address });
  const [cardData, setCardData] = useState<any>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [recentTx, setRecentTx] = useState<any[]>([]);
  
  useEffect(() => {
    // TODO: Update with actual backend URL
    const socket = io('http://localhost:5000');
    
    socket.on('nfc:card-detected', (data) => {
      setCardData(data);
      toast.success('Card detected!');
      setIsScanning(false);
    });
    
    socket.on('payment:update', (data) => {
      setRecentTx(prev => [data, ...prev].slice(0, 5));
      toast.success(`Payment processed: $${data.amount}`);
    });
    
    return () => {
      socket.disconnect();
    };
  }, []);
  
  const startNFCScan = () => {
    setIsScanning(true);
    toast('Waiting for NFC card...', { icon: '💳' });
    // Backend will handle actual NFC reading
  };
  
  if (!isConnected) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-6xl font-bold text-white mb-4">NFC DeFi</h1>
          <p className="text-gray-400 mb-8">Tap to pay with crypto</p>
          <ConnectButton />
        </div>
      </div>
    );
  }
  
  return (
    <div className="min-h-screen bg-black text-white">
      <nav className="border-b border-gray-800 p-4">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <h1 className="text-2xl font-bold">NFC DeFi</h1>
          <ConnectButton />
        </div>
      </nav>
      
      <main className="max-w-7xl mx-auto p-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Card Display */}
          <motion.div 
            className="col-span-2 bg-gradient-to-br from-purple-600 to-blue-600 rounded-xl p-8"
            whileHover={{ scale: 1.02 }}
          >
            <div className="flex justify-between items-start mb-8">
              <div>
                <p className="text-white/80">NFC Payment Card</p>
                <p className="text-3xl font-bold">
                  {cardData ? 'Card Active' : 'No Card'}
                </p>
              </div>
              <div className="text-right">
                <p className="text-white/80">Balance</p>
                <p className="text-2xl font-bold">
                  {balance ? `${parseFloat(formatEther(balance.value)).toFixed(4)} ETH` : '0.00'}
                </p>
              </div>
            </div>
            
            <div className="mb-6">
              <p className="text-white/60 text-sm">Card Hash</p>
              <p className="font-mono">
                {cardData?.cardHash || '0x...'}
              </p>
            </div>
            
            <button
              onClick={startNFCScan}
              disabled={isScanning}
              className="w-full py-3 bg-white/20 hover:bg-white/30 rounded-lg transition-colors disabled:opacity-50"
            >
              {isScanning ? 'Scanning...' : 'Tap NFC Card'}
            </button>
          </motion.div>
          
          {/* Stats */}
          <div className="space-y-4">
            <div className="bg-gray-900 rounded-xl p-6">
              <p className="text-gray-400 mb-2">Daily Spent</p>
              <p className="text-2xl font-bold">$0.00</p>
              <p className="text-gray-400 text-sm mt-1">Limit: $1,000</p>
            </div>
            
            <div className="bg-gray-900 rounded-xl p-6">
              <p className="text-gray-400 mb-2">Rewards</p>
              <p className="text-2xl font-bold text-green-400">$0.00</p>
              <p className="text-gray-400 text-sm mt-1">1% Cashback</p>
            </div>
            
            <div className="bg-gray-900 rounded-xl p-6">
              <p className="text-gray-400 mb-2">Staked</p>
              <p className="text-2xl font-bold text-purple-400">$0.00</p>
              <p className="text-gray-400 text-sm mt-1">5% APY</p>
            </div>
          </div>
        </div>
        
        {/* Recent Transactions */}
        <div className="mt-8 bg-gray-900 rounded-xl p-6">
          <h2 className="text-xl font-bold mb-4">Recent Transactions</h2>
          {recentTx.length === 0 ? (
            <p className="text-gray-400">No transactions yet</p>
          ) : (
            <div className="space-y-2">
              {recentTx.map((tx, i) => (
                <div key={i} className="flex justify-between items-center p-3 bg-gray-800 rounded">
                  <div>
                    <p className="font-medium">${tx.amount}</p>
                    <p className="text-gray-400 text-sm">{tx.merchant}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-green-400 text-sm">+${tx.rewards}</p>
                    <p className="text-gray-400 text-xs">{new Date(tx.timestamp).toLocaleTimeString()}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}