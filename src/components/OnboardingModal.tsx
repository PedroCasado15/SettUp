import { useState } from "react";
import {
  ShieldCheck,
  Sparkles,
  Search,
  ChevronRight,
  ChevronLeft,
  X,
} from "lucide-react";

interface OnboardingModalProps {
  open: boolean;
  onClose: () => void;
}

const STEPS = [
  {
    icon: ShieldCheck,
    badge: "Passo 1 de 3 • Segurança",
    title: "Bem-vindo ao SettUp",
    description:
      "Todo ajuste feito aqui é 100% reversível e cria backup automático antes da primeira alteração. Sem injeção de DLLs e com 0 MB de RAM quando você fecha o app.",
    bullets: [
      "Limpeza Segura envia arquivos antigos direto para a Lixeira.",
      "Você pode desfazer ações pelo Histórico ou direto nos avisos.",
      "Itens que exigem Administrador só rodam quando você autorizar.",
    ],
  },
  {
    icon: Sparkles,
    badge: "Passo 2 de 3 • Personalização & v2.0",
    title: "Wallpaper Engine, Rainmeter & Windhawk",
    description:
      "Na v2.0 o SettUp traz um motor próprio de papel de parede animado atrás dos ícones (com pausa automática em jogos e na bateria), além de Skins Rainmeter (.rmskin), Mond PT-BR e os melhores Mods do Windhawk.",
    bullets: [
      "Papel de Parede Animado: 5 presets embutidos + suporte a MP4, WebM, GIF e imagens.",
      "Bandeja do Sistema: continue com seu fundo ativo mesmo fechando a janela principal.",
      "Skins Rainmeter e Mods Windhawk reunidos em abas separadas e seguras.",
    ],
  },
  {
    icon: Search,
    badge: "Passo 3 de 3 • Atalhos",
    title: "Encontre tudo em segundos",
    description:
      "Use a busca rápida para pular direto para qualquer página, ajuste, widget ou ação sem procurar pelos menus.",
    bullets: [
      "Pressione Ctrl+K em qualquer tela para abrir a busca rápida.",
      "Clique em Desfazer nos avisos verdes para reverter imediatamente.",
      "Clique no ícone ? na barra superior quando quiser rever este guia.",
    ],
  },
];

export function OnboardingModal({ open, onClose }: OnboardingModalProps) {
  const [step, setStep] = useState(0);

  if (!open) return null;

  const current = STEPS[step];
  const Icon = current.icon;
  const isLast = step === STEPS.length - 1;

  const finish = () => {
    setStep(0);
    onClose();
  };

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={finish}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Guia de boas-vindas do SettUp"
        className="animate-modal-pop w-full max-w-lg rounded-2xl border border-white/14 bg-[#14141d] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#e5a93c]/40 bg-[#e5a93c]/15 text-[#e5a93c]">
            <Icon className="h-5 w-5" />
          </div>
          <button
            type="button"
            onClick={finish}
            aria-label="Fechar guia de boas-vindas"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#e5a93c]">
            {current.badge}
          </div>
          <h2 className="mt-1 text-xl font-semibold text-zinc-50">
            {current.title}
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-zinc-300">
            {current.description}
          </p>
        </div>

        <ul className="mt-4 space-y-2 rounded-xl border border-white/[0.08] bg-black/25 p-3.5 text-xs text-zinc-300">
          {current.bullets.map((bullet) => (
            <li key={bullet} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#e5a93c]" />
              <span>{bullet}</span>
            </li>
          ))}
        </ul>

        <div className="mt-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {STEPS.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all ${
                  idx === step ? "w-6 bg-[#e5a93c]" : "w-1.5 bg-white/20"
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                className="sett-btn inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.1] cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Anterior</span>
              </button>
            )}
            <button
              type="button"
              onClick={isLast ? finish : () => setStep((s) => s + 1)}
              className="sett-btn inline-flex items-center gap-1 rounded-lg bg-[#e5a93c] px-4 py-1.5 text-xs font-semibold text-[#12100b] hover:bg-[#f0b84f] cursor-pointer"
            >
              <span>{isLast ? "Começar a usar" : "Próximo"}</span>
              {!isLast && <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
