pipeline {
  agent any

  options {
    disableConcurrentBuilds()
    timestamps()
    buildDiscarder(logRotator(numToKeepStr: '20'))
    timeout(time: 20, unit: 'MINUTES')
  }

  environment {
    APP_ROOT = '/opt/pharmacare'
    APP_URL = 'https://pharma.93-127-194-128.sslip.io'
    RELEASE_IMAGE = "pharmacare-app:${BUILD_NUMBER}"
  }

  stages {
    stage('Checkout') {
      steps {
        checkout scm
      }
    }

    stage('Build') {
      steps {
        sh 'docker build --pull -t "$RELEASE_IMAGE" .'
      }
    }

    stage('Test') {
      steps {
        sh 'docker run --rm --user root --entrypoint npm "$RELEASE_IMAGE" test -- --run'
      }
    }

    stage('Backup') {
      steps {
        sh '''
          docker run --rm \
            -v /var/run/docker.sock:/var/run/docker.sock \
            -v "$APP_ROOT:$APP_ROOT" \
            -w "$APP_ROOT" \
            docker:cli sh ./scripts/backup.sh
        '''
      }
    }

    stage('Release configuration') {
      steps {
        sh '''
          docker run --rm --user root \
            -v "$APP_ROOT:/release" \
            --entrypoint sh "$RELEASE_IMAGE" -c '
              cp /app/docker-compose.production.yml /release/docker-compose.production.yml
              cp /app/Dockerfile /release/Dockerfile
              cp /app/package.json /release/package.json
              cp /app/package-lock.json /release/package-lock.json
              mkdir -p /release/prisma /release/scripts
              cp -R /app/prisma/. /release/prisma/
              cp -R /app/scripts/. /release/scripts/
              chmod 750 /release/scripts/backup.sh
            '
        '''
      }
    }

    stage('Deploy') {
      steps {
        sh '''
          if docker image inspect pharmacare-app:latest >/dev/null 2>&1; then
            docker tag pharmacare-app:latest pharmacare-app:rollback
          fi
          docker tag "$RELEASE_IMAGE" pharmacare-app:latest
          docker run --rm \
            -v /var/run/docker.sock:/var/run/docker.sock \
            -v "$APP_ROOT:$APP_ROOT" \
            -w "$APP_ROOT" \
            docker:cli compose --env-file .env.production \
              -f docker-compose.production.yml up -d --no-build --no-deps app
        '''
      }
    }

    stage('Verify') {
      steps {
        sh '''
          docker run --rm --network host --entrypoint node "$RELEASE_IMAGE" -e "
            const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
            (async () => {
              for (let attempt = 1; attempt <= 18; attempt += 1) {
                try {
                  const response = await fetch('http://127.0.0.1:4180/api/health');
                  if (response.ok) process.exit(0);
                } catch (_) {}
                await wait(5000);
              }
              process.exit(1);
            })();
          "
          docker run --rm --network host --entrypoint node "$RELEASE_IMAGE" -e "
            fetch('$APP_URL').then(response => {
              if (!response.ok) process.exit(1);
              console.log('Production verification passed:', response.status);
            }).catch(() => process.exit(1));
          "
        '''
      }
    }
  }

  post {
    success {
      echo "PharmaCare ${BUILD_NUMBER} deployed successfully to ${APP_URL}"
    }
    always {
      sh 'docker image prune -f --filter "until=168h" || true'
      deleteDir()
    }
  }
}
