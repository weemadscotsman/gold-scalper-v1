import React from 'react';
import { LogEntry } from '../types';

interface Props {
  logs: LogEntry[];
}

export const TerminalLog: React.FC<Props> = ({ logs }) => {
  return (
    <div className="bg-black border border-gray-800 h-full flex flex-col font-mono text-xs rounded-lg overflow-hidden shadow-[0_0_10px_rgba(0,0,0,0.5)]">
      <div className="bg-gray-900 px-3 py-1 border-b border-gray-800 text-gray-400 flex justify-between items-center">
        <span>SYSTEM LOGS // AUDIT TRAIL</span>
        <div className="flex gap-2">
           <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></div>
           <div className="w-2 h-2 rounded-full bg-yellow-500"></div>
           <div className="w-2 h-2 rounded-full bg-green-500"></div>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {logs.map((log) => (
          <div key={log.id} className="flex gap-2">
            <span className="text-gray-600">[{log.timestamp}]</span>
            <span className={`
              ${log.type === 'INFO' ? 'text-blue-400' : ''}
              ${log.type === 'SUCCESS' ? 'text-emerald-400' : ''}
              ${log.type === 'WARNING' ? 'text-amber-400' : ''}
              ${log.type === 'ERROR' ? 'text-rose-500' : ''}
              ${log.type === 'TRADE' ? 'text-fuchsia-400' : ''}
              ${log.type === 'SYSTEM' ? 'text-gray-500 font-bold' : ''}
              ${log.type === 'NETWORK' ? 'text-purple-400' : ''}
            `}>
              {log.type.padEnd(7)}
            </span>
            <span className="text-gray-300">:: {log.message}</span>
          </div>
        ))}
        {logs.length === 0 && <div className="text-gray-700 italic">Waiting for system start...</div>}
      </div>
    </div>
  );
};