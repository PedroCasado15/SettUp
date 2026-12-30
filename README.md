<div align="center">
  <img src="src/assets/settup-icon.png" alt="SettUp" width="96" height="96" />
  <h1>SettUp</h1>
  <p><strong>Otimizador pessoal seguro e 100% reversível para Windows 10/11</strong></p>
  <p>Construído com <strong>Rust</strong>, <strong>Tauri v2</strong>, <strong>React</strong>, <strong>TypeScript</strong> e <strong>Tailwind CSS</strong> — leve, nativo e sem anúncios.</p>
  <p>
    <a href="https://github.com/PedroCasado15/SettUp/releases/latest">
      <img src="https://img.shields.io/badge/Download-v1.3.0-e5a93c?style=for-the-badge" alt="Download SettUp v1.3.0" />
    </a>
    <img src="https://img.shields.io/badge/Windows-10%20%2F%2011%20(x64)-c9384a?style=for-the-badge" alt="Windows 10/11 x64" />
    <img src="https://img.shields.io/badge/License-MIT-22c55e?style=for-the-badge" alt="MIT License" />
  </p>
</div>

---

## Download

Baixe a versão mais recente na página de **[Releases](https://github.com/PedroCasado15/SettUp/releases/latest)**:

- **`SettUp_1.3.0_x64-setup.exe` (Recomendado — Instalador):** instala em Português do Brasil para o usuário atual (sem exigir Administrador), cria atalho na **Área de Trabalho** e no **Menu Iniciar** com o ícone oficial.
- **`SettUp_1.3.0_x64-portable.exe` (Portátil):** executável único para rodar direto sem instalar.

> **Aviso sobre o Windows Defender SmartScreen**
>
> Como o SettUp é um projeto pessoal gratuito e open-source sem certificado pago de assinatura de código (*Code Signing*), o Windows pode exibir a tela azul *"O Windows protegeu o computador"* na primeira execução.
>
> Para abrir normalmente: clique em **Mais informações** → **Executar assim mesmo**. Todo o código-fonte está aberto neste repositório para transparência total.

---

## Funcionalidades

### Visão Geral
- Detecção automática de **Notebook** (com % de bateria, status de carregador e saúde real) vs. **PC de Mesa**.
- Anéis radiais em tempo real para **CPU** e **Memória RAM**, uptime e uso dos discos.
- **Otimização Segura em 1 Clique** adaptada ao seu dispositivo, salvando snapshot único para desfazer tudo pelo Histórico.

### Limpeza Segura
- **Temporários & Caches:** pré-visualização e limpeza com confirmação em `%TEMP%`, `C:\Windows\Temp`, cache do Windows Update, cache de shaders DirectX, miniaturas (`thumbcache_*.db` / `iconcache_*.db`) e Lixeira — ignorando arquivos em uso sem travar.
- **Arquivos Antigos:** busca arquivos parados em **Downloads**, **Área de Trabalho** e **Documentos** por idade e tamanho (com filtro só de instaladores/compactados) e envia os selecionados para a **Lixeira do Windows** (nada é apagado permanentemente).
- **Raio-X de Disco:** analisador somente leitura mostrando as maiores pastas (com drill-down) e os 20 maiores arquivos.

### Inicialização
- Lista entradas de `HKCU\...\Run` e `HKLM\...\Run` e ativa/desativa via `StartupApproved\Run` (mesmo mecanismo não destrutivo do Gerenciador de Tarefas).
- **Detector de entradas órfãs:** identifica atalhos cujo executável não existe mais no disco e permite remover com **backup automático no Histórico** para restaurar se precisar.

### Ajustes do Windows
- Toggles seguros e reversíveis (Privacidade, Visual & Fluidez, Modo de Jogo e **HAGS**) com backup automático em `%LOCALAPPDATA%\SettUp\backup.json`.
- **Plano de Energia Inteligente:** recomenda automaticamente *Equilibrado* para notebooks e *Alto Desempenho* para PCs de mesa.

### Ferramentas Extras
- **Apps (WinGet):** verifica programas desatualizados e atualiza individualmente ou em lote direto das fontes oficiais da Microsoft.
- **Saúde & Rede:** relatório real da saúde da bateria (`powercfg /batteryreport`), limpeza de cache DNS (`ipconfig /flushdns`), teste paralelo de latência DNS (Cloudflare, Google, Quad9 e OpenDNS) e atalhos oficiais para **DISM CheckHealth** e **SFC**.
- **Automações:** rotina automática opcional **ao abrir o SettUp** e/ou **ao iniciar o Windows em modo silencioso (`--autorun`)**, executando em puro Rust sem abrir janela e encerrando em seguida (**0 MB de RAM** em repouso).
- **Segurança & Histórico:** criação de **Ponto de Restauração do Windows** em 1 clique e log local com botão **Reverter** para ações reversíveis.

---

## Como compilar a partir do código-fonte

### Pré-requisitos
- [Node.js](https://nodejs.org/) (LTS)
- [Rust](https://rustup.rs/) (`stable-x86_64-pc-windows-msvc`)
- [Visual Studio 2022 C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) (workload *Desenvolvimento para desktop com C++*)

### Comandos
```powershell
npm install
npm run tauri dev     # Modo desenvolvimento
npm run tauri build   # Gera executável + instalador NSIS em src-tauri/target/release/bundle/nsis/
```

---

## Testes
```powershell
cd src-tauri
cargo test --lib
```

---

## Licença

Distribuído sob a licença **MIT**. Veja [LICENSE](LICENSE) para mais detalhes.
