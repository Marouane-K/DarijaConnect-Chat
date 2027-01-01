import { ValidationPipe } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { siteUrl } from './platform.js';

// En local, les variables viennent de .env ; en ligne, de l'hébergeur.
if (existsSync('.env')) process.loadEnvFile('.env');

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Les enregistrements audio et les PDF dépassent la limite par défaut (100 ko).
  app.useBodyParser('json', { limit: '12mb' });
  app.disable('x-powered-by');
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
  app.enableCors({ origin: siteUrl() });

  const config = new DocumentBuilder().setTitle('DarijaConnect API').setVersion('0.1').build();
  // Vercel n'embarque pas les fichiers de Swagger UI : ils viennent alors d'un CDN.
  const cdn = 'https://cdn.jsdelivr.net/npm/swagger-ui-dist@5';
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config), {
    ...(process.env.VERCEL && {
      customCssUrl: `${cdn}/swagger-ui.css`,
      customJs: [`${cdn}/swagger-ui-bundle.js`, `${cdn}/swagger-ui-standalone-preset.js`],
    }),
  });

  await app.listen(process.env.PORT ?? 3000);
}
// Sans « await » : Vercel capte le serveur pendant listen() et n'en confirme jamais l'ouverture.
// Attendre ici bloquerait le chargement du module (arrêt avec le code 13).
void bootstrap();
