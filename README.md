# LINEA

Navegação holográfica 3D em tempo real. Um GPS minimalista com estética cyber/Y2K, que mostra o mundo inteiro como um globo e te leva a qualquer lugar.

## Funcionalidades

- **Globo 3D em tempo real** — o mundo inteiro, com transição suave do globo para a rua.
- **Sua localização ao vivo** — marcador holográfico que gira com a sua direção.
- **Busca de endereços** com sugestões enquanto digita (em qualquer país).
- **Tempo de chegada por modo**: carro, bike e a pé, calculados ao mesmo tempo.
- **Rota em holograma 3D** — linha brilhante com fluxo animado, parede de luz ao longo do caminho e feixe vertical no destino.
- **Navegação curva a curva** em português, com distância até a próxima manobra, tempo restante e horário de chegada.
- **Recalcula a rota** sozinho quando você sai do caminho.
- **Prédios 3D holográficos**, alternância 2D/3D, bússola e botão para voltar ao globo.
- **Modo SIMULAR** para testar o trajeto no computador.
- Clique com o botão direito no mapa para definir o destino ali.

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
