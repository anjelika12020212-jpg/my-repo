interface Props {
  messages: Array<{ text: string; type: 'success' | 'error' | 'info' }>;
}

/** Область отображения сообщений об операциях */
export default function MessagePanel({ messages }: Props) {
  if (messages.length === 0) return null;

  return (
    <div className="space-y-2">
      {messages.map((msg, i) => (
        <div
          key={i}
          className={`px-4 py-2 rounded-lg text-sm ${
            msg.type === 'success'
              ? 'bg-green-50 text-green-800 border border-green-200'
              : msg.type === 'error'
                ? 'bg-red-50 text-red-800 border border-red-200'
                : 'bg-blue-50 text-blue-800 border border-blue-200'
          }`}
        >
          {msg.text}
        </div>
      ))}
    </div>
  );
}
