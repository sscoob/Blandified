import type { GameDef, GameItem, ItemProgress, ReferenceModeDef } from './types.ts';
import { PageHeader } from './ui.tsx';

interface Props {
  game: GameDef;
  mode: ReferenceModeDef;
  packTitle: string;
  packItems: readonly GameItem[];
  progress: Record<string, ItemProgress>;
  onBack: () => void;
  onOpenSettings: () => void;
}

export function GameReferenceView({ game, mode, packTitle, packItems, progress, onBack, onOpenSettings }: Props) {
  const Reference = game.Reference;
  return (
    <div className="min-h-dvh w-full bg-[var(--bg)] text-[var(--text)]" data-game-reference={game.id}>
      <PageHeader title={mode.title} subtitle={`${game.title} · ${packTitle}`} onBack={onBack} onOpenSettings={onOpenSettings} />
      <main className="mx-auto w-full max-w-xl px-4 pt-4 safe-bottom pb-10">
        {Reference ? <Reference items={packItems} progress={progress} /> : null}
      </main>
    </div>
  );
}
