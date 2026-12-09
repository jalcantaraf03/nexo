# Nexo · Frontend

Aplicación web en React (Vite) y Tailwind, instalable como PWA. Tiene dos caras:

- **Portal del candidato:** enlace único, sin cuenta. Sube cada documento desde el celular y ve al instante si fue aceptado o por qué se bloqueó.
- **Panel del reclutador:** solicitudes, avance de cada persona, checklist de documentos y revisión final.

## Correr en local

```bash
npm install
VITE_API_URL=http://localhost:4002/api npm run dev
npm test     # 9 pruebas de validación (RUT y formulario de la persona)
npm run build
```
