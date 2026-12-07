# Modo noturno

`dark.css` é gerado. Para mudar o tema escuro, edite `dark-base.css` (cores) ou
`dark-fixes.css` (ajustes manuais) e rode:

    pip install tinycss2
    python3 tools/make_dark.py .

O script lê as folhas de estilo claras e cria a versão escura de cada cor fixa.
