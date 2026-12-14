# Makefile do ARA 430 Metrô — mapa de monorepo local em TypeScript.
# Node 22+ com type stripping nativo: sem build, sem dependências.

.PHONY: build test demo grafico serve clean

build:
	./bin/ara430 --version

test:
	node --test tests/*.test.ts

demo:
	./bin/ara430 demo

grafico:
	./bin/ara430 grafico > assets/grafico.svg

serve:
	./bin/ara430 serve

clean:
	rm -rf node_modules dist
