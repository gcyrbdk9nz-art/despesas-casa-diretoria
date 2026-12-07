# Despesas Casa Diretoria (DCD)

App web instalável (PWA) para registrar as notas de compra da casa: foto ou scan da nota, leitura do QR da NFC-e e dos itens (OCR no próprio aparelho), nota travada depois de salva, e envio do mês por e-mail ou WhatsApp com:

- planilha .xlsx protegida (abas Itens, Notas, Painel, Mês a mês, Auditoria);
- PDF do relatório;
- .zip com as fotos das notas (SHA-256 de cada foto na aba Auditoria).

Tudo roda no celular, sem servidor e sem chamadas externas. Os dados ficam no aparelho (IndexedDB).
A senha da proteção da planilha não está no código: só o hash (SHA-512, 100.000 voltas).
