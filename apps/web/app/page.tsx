import { messages } from '@/lib/messages/vi';

export default function HomePage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-2 p-4">
      <h1 className="text-2xl font-bold">{messages.app.name}</h1>
      <p className="text-muted-foreground">{messages.home.status}</p>
    </main>
  );
}
