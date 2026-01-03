FROM nginx:alpine

# Copy static files to nginx html directory
COPY index.html /usr/share/nginx/html/
COPY app.js /usr/share/nginx/html/
COPY styles.css /usr/share/nginx/html/
COPY data/ /usr/share/nginx/html/data/

# Expose port 80
EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
