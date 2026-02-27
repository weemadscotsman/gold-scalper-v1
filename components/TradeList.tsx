import React from 'react';
import { Trade } from '../types';

interface Props {
  trades: Trade[];
}

export const TradeList: React.FC<Props> = ({ trades }) => {
  return (
    <div className="bg-gray-900/50 border border-gray-800 rounded-lg h-full overflow-hidden flex flex-col">
      <div className="px-3 py-2 border-b border-gray-800 text-xs text-gray-400 font-bold uppercase">
        Trade History
      </div>
      <div className="flex-1 overflow-y-auto">
        <table className="w-full text-left text-xs font-mono">
          <thead className="bg-gray-800/50 text-gray-500 sticky top-0">
            <tr>
              <th className="p-2">Type</th>
              <th className="p-2">Entry</th>
              <th className="p-2">Exit</th>
              <th className="p-2 text-right">PnL</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800">
            {trades.map((trade) => (
              <tr key={trade.id} className="hover:bg-gray-800/30">
                <td className={`p-2 font-bold ${trade.signal_type === 'BUY' ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {trade.signal_type}
                </td>
                <td className="p-2 text-gray-300">{trade.entry_price.toFixed(2)}</td>
                <td className="p-2 text-gray-300">{trade.exit_price?.toFixed(2) || '-'}</td>
                <td className={`p-2 text-right font-bold ${trade.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {trade.pnl >= 0 ? '+' : ''}{trade.pnl.toFixed(2)}
                </td>
              </tr>
            ))}
            {trades.length === 0 && (
               <tr><td colSpan={4} className="p-4 text-center text-gray-600 italic">No trades recorded yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};