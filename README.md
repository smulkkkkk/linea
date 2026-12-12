# LINEA

Mapas e navegação 3D em tempo real, com visual minimalista Y2K. O mundo inteiro como um globo, rotas em holograma e um tema que acompanha o sol.

## Funcionalidades

- **Tema dia e noite automático**, calculado pela posição real do sol onde você está (ou fixo em Dia/Noite).
- **Globo 3D** com transição suave até o nível da rua, prédios 3D e modo **satélite**.
- **Localização ao vivo** com direção e círculo de precisão.
- **Busca de endereços e lugares** no mundo todo, com sugestões enquanto digita.
- **Categorias por perto**: cafés, restaurantes, postos, mercados, farmácias, estacionamentos, hotéis e hospitais.
- **Ficha do lugar** com distância, tempo de carro, horário, telefone e site (quando disponíveis).
- **Lugares salvos, Casa, Trabalho e recentes**, guardados no navegador.
- **Compartilhar lugar** por link.
- **Rotas de carro, bike e a pé** calculadas ao mesmo tempo, com **rotas alternativas** e lista de passos.
- **Rota em holograma**: linha iridescente animada, parede de luz e feixe no destino.
- **Navegação curva a curva com voz** em português, próxima manobra, velocímetro, visão geral e tela sempre ligada.
- **Recalcula a rota** sozinho quando você sai do caminho.
- **Simular** o trajeto para testar no computador.
- Clique com o botão direito (ou segure no celular) para marcar um ponto no mapa.
- Instalável como app (PWA). Atalho `/` para buscar.

## Como rodar

Precisa de um servidor local (a geolocalização só funciona em `localhost` ou `https`).

```bash
npm start
```

Depois abra <http://localhost:5280>.

## Tecnologias

- [MapLibre GL JS](https://maplibre.org/) — mapa 3D e globo
- [OpenFreeMap](https://openfreemap.org/) — mapas vetoriais (dados © OpenStreetMap)
- [Photon](https://photon.komoot.io/) — busca de endereços
- [OSRM / FOSSGIS](https://routing.openstreetmap.de/) — rotas de carro, bike e a pé

Nenhuma chave de API é necessária.

## Licença

Todos os direitos reservados. Veja [LICENSE](LICENSE).
Este é um projeto pessoal e **não aceita contribuições** (issues ou pull requests).
