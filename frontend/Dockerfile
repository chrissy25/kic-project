FROM nginx:alpine

RUN printf 'server {\n    listen 80;\n    root /usr/share/nginx/html;\n    index index.html;\n    add_header Cache-Control "no-cache" always;\n}\n' > /etc/nginx/conf.d/default.conf

COPY index.html tokens.css base.css styles.css app.js docs.js backends.json /usr/share/nginx/html/

EXPOSE 80
