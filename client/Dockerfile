FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx vite build
EXPOSE 5173
# `vite preview` serves the production build and proxies /api to the API container.
CMD ["npx", "vite", "preview", "--host", "0.0.0.0", "--port", "5173"]
