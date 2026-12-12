# LINEA

Mapas e navegação 3D em tempo real, com visual Y2K molhado: vidro líquido, gotas e brilho iridescente. O mundo inteiro como um globo, rotas em holograma e uma luz que acompanha o sol.

## Funcionalidades

**Mapa e visual**
- **Luz pelo horário real**: aurora rosa, dia, pôr do sol dourado e noite, calculados pela posição do sol onde você está (ou fixos).
- **Paletas do holograma**: Iris, Bubblegum, Aqua, Chrome e Lime.
- **Marcador personalizável**: seta, gota, estrela ou carro.
- **Barra lateral líquida** com uma gota que escorre até a opção escolhida.
- **Globo 3D**, prédios 3D e modo **satélite**.

**Busca e lugares**
- **Busca de endereços e lugares** no mundo todo, também por **voz** (Chrome e Edge).
- **Categorias por perto**: cafés, restaurantes, postos, mercados, farmácias e outras.
- **Ficha do lugar** com distância, tempo de carro e **clima no destino**.
- **Salvos, Casa, Trabalho e recentes**; compartilhar lugar por link.

**Rotas e navegação**
- **Carro, bike e a pé** ao mesmo tempo, com **rotas alternativas**.
- **Até 3 paradas** por rota.
- **Evitar pedágio, rodovia e balsa.**
- **Navegação com voz** em português, com **faixas recomendadas** e **limite de velocidade** (o velocímetro fica vermelho acima do limite).
- **Recalcula a rota** sozinho; **simular** o trajeto para testar.
- **Viagem ao vivo**: compartilhe um link e a outra pessoa acompanha você chegando.
- **Histórico de viagens** com mini-mapa de cada trajeto.
- **Avisos da comunidade**: buraco, blitz, alagamento, acidente, obra e perigo.

**Gotinha, a mascote**
- Um bichinho de gosma no canto da tela, que pisca, segue o cursor e muda de humor.
- Responde dúvidas sobre o app e executa comandos: “rota para Paulista”, “cafés por perto”, “tema noite”, “paleta aqua”, “onde estou”, “quanto tempo demora”.
- Modo IA opcional para perguntas livres (veja abaixo).

**Offline**
- **Baixar a área visível** do mapa para usar sem sinal.
- A rota em andamento fica salva e pode ser **retomada** se a página fechar.
- Instalável como app (PWA). Atalho `/` para buscar.

## Como rodar

```bash
npm start
```

Depois abra <http://localhost:5280>.

Viagem ao vivo e avisos usam o servidor do próprio projeto (`server.js`). Por isso, só funcionam rodando com `npm start`, não em hospedagem estática.

### IA da Gotinha (opcional)

Sem configurar nada, a Gotinha responde sobre o app e executa comandos. Para ela responder perguntas livres com o Claude, instale as dependências e faça login (ou defina `ANTHROPIC_API_KEY`) antes do `npm start`:

```bash
npm install
ant auth login
```

## Tecnologias

- [MapLibre GL JS](https://maplibre.org/): mapa 3D e globo
- [OpenFreeMap](https://openfreemap.org/): mapas vetoriais (dados © OpenStreetMap)
- [Photon](https://photon.komoot.io/): busca de endereços
- [Valhalla / FOSSGIS](https://valhalla1.openstreetmap.de/): rotas, faixas e limites de velocidade ([OSRM](https://routing.openstreetmap.de/) como reserva)
- [Open-Meteo](https://open-meteo.com/): clima

Nenhuma chave de API é necessária.

## Licença

Todos os direitos reservados. Veja [LICENSE](LICENSE).
Este é um projeto pessoal e **não aceita contribuições** (issues ou pull requests).
