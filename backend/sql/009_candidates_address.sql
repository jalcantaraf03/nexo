-- Alta de personas desde el panel: dirección y comuna (opcionales). Aditivo: no cambia las filas existentes.
alter table candidates add column if not exists address text;
alter table candidates add column if not exists commune text;
