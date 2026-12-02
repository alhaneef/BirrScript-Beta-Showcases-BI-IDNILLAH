# BismiLLAH Ar-Rahman Ar-Roheem. Generated for Render deployment.
FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY . .
EXPOSE 3000
CMD ["npm", "start"]
