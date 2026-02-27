import { ExchangeConfig, Trade } from '../types';

export class ExchangeService {
  private config: ExchangeConfig | null = null;
  private latency = 150; // ms

  connect(config: ExchangeConfig): Promise<boolean> {
    return new Promise((resolve) => {
      setTimeout(() => {
        this.config = { ...config, isConnected: true };
        resolve(true);
      }, 800);
    });
  }

  placeOrder(side: 'BUY' | 'SELL', symbol: string, quantity: number, price: number): Promise<string> {
    return new Promise((resolve, reject) => {
      if (!this.config?.isConnected) {
        reject('Exchange not connected');
        return;
      }
      
      // Simulate network request
      setTimeout(() => {
        resolve(`ORD-${Math.floor(Math.random() * 1000000)}`);
      }, this.latency + Math.random() * 50);
    });
  }

  closeOrder(orderId: string, price: number): Promise<boolean> {
     return new Promise((resolve, reject) => {
      if (!this.config?.isConnected) {
        reject('Exchange not connected');
        return;
      }
      setTimeout(() => {
        resolve(true);
      }, this.latency);
    });
  }

  getBalance(): Promise<number> {
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve(10000 + (Math.random() * 10)); // Mock balance
      }, 200);
    });
  }
}