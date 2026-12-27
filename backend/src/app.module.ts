import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AdminController } from './admin/admin.controller.js';
import { TeamController } from './admin/team.controller.js';
import { UsersController } from './admin/users.controller.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { MailService } from './auth/mail.service.js';
import { VisitorLimit } from './limit.js';
import { ProfileController } from './auth/profile.controller.js';
import { ContactController } from './contact/contact.controller.js';
import { ChatController } from './chat/chat.controller.js';
import { GeminiService } from './chat/gemini.service.js';
import { HistoryController } from './history/history.controller.js';
import { HistoryService } from './history/history.service.js';
import { NewsletterController } from './newsletter/newsletter.controller.js';
import { SpeechController } from './speech/speech.controller.js';
import { SpeechService } from './speech/speech.service.js';
import { Database } from './rag/database.js';
import { RagService } from './rag/rag.service.js';

@Module({
  controllers: [
    AppController,
    ChatController,
    AdminController,
    TeamController,
    UsersController,
    AuthController,
    ProfileController,
    ContactController,
    HistoryController,
    NewsletterController,
    SpeechController,
  ],
  providers: [
    AppService,
    AuthService,
    Database,
    GeminiService,
    HistoryService,
    MailService,
    RagService,
    SpeechService,
    TeamController,
    // Par route, par minute et par visiteur, pour protéger les quotas gratuits.
    { provide: APP_GUARD, useClass: VisitorLimit },
  ],
})
export class AppModule {}
