# Configuração do Firebase

O aplicativo usa o projeto `sutura-guiada` e o SDK modular do Firebase 12.18.0.
A configuração web é pública por definição; a proteção dos dados depende da
autenticação e das regras do Firestore.

## 1. Habilitar login Google

No Firebase Console:

1. abra **Authentication**;
2. escolha **Sign-in method**;
3. habilite **Google**;
4. escolha o e-mail de suporte e salve.

Depois que a Netlify criar o domínio, adicione esse domínio em
**Authentication → Settings → Authorized domains**.

## 2. Criar o Cloud Firestore

1. abra **Firestore Database**;
2. crie o banco padrão em modo de produção;
3. escolha uma região apropriada para os usuários do produto;
4. não use regras públicas de teste.

A escolha de região é permanente para o banco e deve ser feita pelo responsável
do projeto.

## 3. Publicar as regras

O arquivo `firestore.rules` permite acesso apenas quando o `uid` autenticado é o
mesmo do caminho `/users/{uid}`.

```bash
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules
```

## Dados armazenados

```text
users/{uid}/private/movementProfile
users/{uid}/sessions/{sessionId}
```

O perfil contém mão principal, velocidades de referência, quantidade de amostras
e datas. Cada sessão contém técnica, duração, estabilidade média, visibilidade,
velocidade média, número de orientações, fonte da trajetória e confiança da
detecção automática.

Não são enviados:

- vídeo ou fotografia;
- áudio do ambiente;
- coordenadas quadro a quadro;
- imagens da agulha, do fio ou das mãos.

## Observação de privacidade

Métricas motoras podem ser dados sensíveis. Antes de disponibilizar o produto a
outras pessoas, crie política de privacidade, fluxo para exclusão/exportação de
dados e uma avaliação jurídica aplicável ao local de uso.
