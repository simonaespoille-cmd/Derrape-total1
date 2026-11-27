# Derrape Total 3D — imagen para Render (runtime Docker) u otro servicio de contenedores
FROM node:20-alpine

WORKDIR /app
ENV NODE_ENV=production

# Dependencias primero (aprovecha la caché de Docker)
COPY package*.json ./
RUN npm install --omit=dev && npm cache clean --force

# Código del juego y del servidor
COPY . .

# Render inyecta PORT; 3000 es el valor por defecto en local
ENV PORT=3000
EXPOSE 3000

USER node
CMD ["node", "server.js"]
