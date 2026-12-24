// Jenkins runs on the same server as the app: test, build image, replace the container.
// Needs Jenkins credentials (type "Secret text"): supabase-url, supabase-key, gemini-key.
pipeline {
  agent any
  options { timeout(time: 20, unit: 'MINUTES'); disableConcurrentBuilds() }
  environment { IMAGE = 'myhealth' }
  stages {
    stage('Test') {
      steps { sh 'docker build --target test -t $IMAGE-test .' }
    }
    stage('Build image') {
      steps {
        withCredentials([string(credentialsId: 'supabase-url', variable: 'SB_URL'),
                         string(credentialsId: 'supabase-key', variable: 'SB_KEY')]) {
          sh '''docker build -t $IMAGE:$BUILD_NUMBER -t $IMAGE:latest \
                --build-arg NEXT_PUBLIC_SUPABASE_URL=$SB_URL \
                --build-arg NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$SB_KEY .'''
        }
      }
    }
    stage('Deploy') {
      when { branch 'main' }
      steps {
        withCredentials([string(credentialsId: 'supabase-url', variable: 'SB_URL'),
                         string(credentialsId: 'supabase-key', variable: 'SB_KEY'),
                         string(credentialsId: 'gemini-key', variable: 'GEMINI_API_KEY')]) {
          sh '''docker rm -f $IMAGE || true
                docker run -d --name $IMAGE --restart unless-stopped -p 3000:3000 \
                  -e NEXT_PUBLIC_SUPABASE_URL=$SB_URL \
                  -e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$SB_KEY \
                  -e GEMINI_API_KEY \
                  $IMAGE:latest'''
        }
        sh 'sleep 5; curl -fsS -o /dev/null -w "%{http_code}\\n" http://localhost:3000/login'
      }
    }
  }
  post { always { sh 'docker image prune -f || true' } }
}
